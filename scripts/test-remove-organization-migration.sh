#!/usr/bin/env bash
# Exercise the destructive migration only in an isolated PostgreSQL container.
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
image=postgres:17-alpine@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0
container_id=$(docker run -d -e POSTGRES_PASSWORD=isolated-password -e POSTGRES_DB=migration_test -v "$repo_root/database:/review:ro" "$image")
trap 'docker rm -f "$container_id" >/dev/null' EXIT
for _ in $(seq 1 30); do
  if docker exec "$container_id" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
psql=(docker exec -i "$container_id" psql -U postgres -d migration_test -X -v ON_ERROR_STOP=1 -q)
"${psql[@]}" <<'SQL'
CREATE TABLE users (id integer PRIMARY KEY);
CREATE TABLE tenants (id integer PRIMARY KEY);
CREATE TABLE admin_accounts (id integer PRIMARY KEY, role text NOT NULL, tenant_id integer REFERENCES tenants(id));
CREATE TABLE admin_audits (admin_id integer REFERENCES admin_accounts(id), path text NOT NULL);
CREATE TABLE audit_logs (actor_admin_id integer REFERENCES admin_accounts(id) ON DELETE SET NULL, tenant_id integer REFERENCES tenants(id) ON DELETE SET NULL, action text NOT NULL);
CREATE TABLE revoked_user_tokens (token_hash text PRIMARY KEY);
CREATE TABLE department_password_attempts (subject_hash text NOT NULL, ip_hash text NOT NULL);
CREATE INDEX department_password_attempts_subject ON department_password_attempts(subject_hash);
CREATE INDEX department_password_attempts_ip ON department_password_attempts(ip_hash);
CREATE TABLE user_login_passwords (user_id integer PRIMARY KEY REFERENCES users(id), password_hash text NOT NULL);
CREATE TABLE sms_outbox (tenant_id bigint, kind text NOT NULL, payload text);
CREATE TABLE organizations (id integer PRIMARY KEY, tenant_id integer REFERENCES tenants(id));
CREATE TABLE department_accounts (id integer PRIMARY KEY, department_id integer REFERENCES organizations(id));
INSERT INTO users VALUES (1);
INSERT INTO tenants VALUES (1);
INSERT INTO admin_accounts VALUES (1,'super_admin',NULL),(2,'tenant_admin',1);
INSERT INTO admin_audits VALUES (1,'/platform/accounts'),(1,'/platform/organization-recovery/audit'),(2,'/tenant/persons');
INSERT INTO audit_logs VALUES (1,NULL,'user.status_change'),(2,1,'org.create');
INSERT INTO revoked_user_tokens VALUES ('av:1:1'),('av:2:1'),('uv:1:1');
INSERT INTO department_password_attempts VALUES ('subject','ip');
INSERT INTO user_login_passwords VALUES (1,'hash');
INSERT INTO sms_outbox VALUES (NULL,'personal-password','keep'),(1,'department-login','remove');
INSERT INTO organizations VALUES (1,1);
INSERT INTO department_accounts VALUES (1,1);
SQL
"${psql[@]}" -f /review/migrations/20261219_remove_organization.sql
"${psql[@]}" <<'SQL'
DO $$ BEGIN
  IF to_regclass('public.tenants') IS NOT NULL OR to_regclass('public.organizations') IS NOT NULL OR to_regclass('public.department_accounts') IS NOT NULL THEN RAISE EXCEPTION 'organization tables remain'; END IF;
  IF (SELECT count(*) FROM users) <> 1 OR (SELECT count(*) FROM user_login_passwords) <> 1 OR (SELECT count(*) FROM personal_password_attempts) <> 1 THEN RAISE EXCEPTION 'personal account data changed'; END IF;
  IF (SELECT count(*) FROM admin_accounts WHERE role='super_admin') <> 1 OR (SELECT count(*) FROM admin_accounts) <> 1 THEN RAISE EXCEPTION 'administrator cleanup failed'; END IF;
  IF (SELECT count(*) FROM admin_audits) <> 1 OR NOT EXISTS (SELECT 1 FROM admin_audits WHERE path='/platform/accounts') THEN RAISE EXCEPTION 'admin audit cleanup failed'; END IF;
  IF (SELECT count(*) FROM audit_logs WHERE action='user.status_change') <> 1 OR (SELECT count(*) FROM audit_logs) <> 1 THEN RAISE EXCEPTION 'audit cleanup failed'; END IF;
  IF (SELECT count(*) FROM revoked_user_tokens) <> 2 OR EXISTS (SELECT 1 FROM revoked_user_tokens WHERE token_hash = 'av:2:1') THEN RAISE EXCEPTION 'administrator token cleanup failed'; END IF;
  IF (SELECT count(*) FROM sms_outbox WHERE kind='personal-password') <> 1 OR (SELECT count(*) FROM sms_outbox) <> 1 THEN RAISE EXCEPTION 'SMS cleanup failed'; END IF;
END $$;
SQL
echo 'Organization removal migration checks passed'
