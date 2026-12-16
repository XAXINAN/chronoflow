#!/usr/bin/env bash
# Verify the least-privilege Java runtime role against a disposable PostgreSQL 17
# container; never touches a configured database. Review item 54.
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
postgres_image=postgres:17-alpine@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0
container_id=$(docker run -d -e POSTGRES_PASSWORD=isolated-owner-password -e POSTGRES_DB=role_test \
  -v "$repo_root/database:/review:ro" "$postgres_image")
trap 'docker rm -f "$container_id" >/dev/null' EXIT
for _ in $(seq 1 30); do
  if docker exec "$container_id" psql -U postgres -d role_test -c 'SELECT 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
owner=(docker exec "$container_id" psql -U postgres -d role_test -X -v ON_ERROR_STOP=1 -q)
app=(docker exec -e 'PGPASSWORD=isolated@role:#password' "$container_id" psql -h 127.0.0.1 -U chronoflow_app -d role_test -X -v ON_ERROR_STOP=1 -q -tA)
fail() { echo "FAIL: $*" >&2; exit 1; }
expect_denied() {
  if "${app[@]}" -c "$1" >/dev/null 2>&1; then fail "app role unexpectedly allowed: $1"; fi
}

"${owner[@]}" -f /review/schema.sql >/dev/null

if "${owner[@]}" -v 'app_password=' -f /review/scripts/provision-app-role.sql >/dev/null 2>&1; then
  fail 'provisioning accepted an empty password'
fi
docker exec -e 'APP_DB_PASSWORD=isolated@role:#password' "$container_id" \
  psql -U postgres -d role_test -X -v ON_ERROR_STOP=1 -q -f /review/scripts/provision-app-role.sql >/dev/null
# Re-running on an existing database must be harmless (upgrade path).
"${owner[@]}" -v 'app_password=isolated@role:#password' -f /review/scripts/provision-app-role.sql >/dev/null

# Business paths used by the Java mappers, including serial/identity sequences.
"${app[@]}" -c "INSERT INTO users(phone,disabled,created_at) VALUES('13900000001',false,now())" >/dev/null
"${app[@]}" -c "INSERT INTO tenants(name,slug,code) VALUES('角色测试','role-test','ROLETEST')" >/dev/null
"${app[@]}" -c "INSERT INTO organizations(tenant_id,name) VALUES((SELECT id FROM tenants LIMIT 1),'测试部门')" >/dev/null
"${app[@]}" -c "INSERT INTO tenant_persons(tenant_id,personnel_number,name,user_id) VALUES((SELECT id FROM tenants LIMIT 1),'T-1','成员',(SELECT id FROM users LIMIT 1))" >/dev/null
"${app[@]}" -c "INSERT INTO tenant_administrator_identities(tenant_id,person_id,password_hash,password_expires_at) VALUES((SELECT id FROM tenants LIMIT 1),(SELECT id FROM tenant_persons LIMIT 1),'hash',now()+interval '7 days')" >/dev/null
"${app[@]}" -c "INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES((SELECT id FROM tenants LIMIT 1),(SELECT id FROM organizations LIMIT 1),(SELECT id FROM tenant_persons LIMIT 1),'member')" >/dev/null
"${app[@]}" -c "INSERT INTO events(user_id,title,start_at,skipped_dates,created_at,updated_at) VALUES((SELECT id FROM users LIMIT 1),'测试日程',now(),'[]',now(),now())" >/dev/null
"${app[@]}" -c "INSERT INTO todos(user_id,title,completed,created_at) VALUES((SELECT id FROM users LIMIT 1),'测试待办',false,now())" >/dev/null
"${app[@]}" -c "INSERT INTO verification_challenges(subject_key,code_hash,expires_at,attempts) VALUES('subject','hash',now()+interval '5 minutes',0)" >/dev/null
"${app[@]}" -c "INSERT INTO audit_logs(actor_kind,tenant_id,action,target_type,result,created_at) VALUES('user',(SELECT id FROM tenants LIMIT 1),'test.action','test','success',now())" >/dev/null
"${app[@]}" -c "UPDATE users SET nickname='新昵称' WHERE phone='13900000001'" >/dev/null
"${app[@]}" -c "SELECT current_user" | grep -qx 'chronoflow_app' || fail 'app connection is not using chronoflow_app'

# Account deletion path from ProfileMapper: delete AI rows without read access to them.
"${app[@]}" -c "DELETE FROM agent_tool_call_audits WHERE user_id=(SELECT id FROM users LIMIT 1)" >/dev/null
"${app[@]}" -c "DELETE FROM chat_messages m USING chat_conversations c WHERE m.conversation_id=c.id AND c.user_id=(SELECT id FROM users LIMIT 1)" >/dev/null
"${app[@]}" -c "DELETE FROM chat_conversations WHERE user_id=(SELECT id FROM users LIMIT 1)" >/dev/null

# Runtime role must not be able to change structure or read other tenants' data.
expect_denied 'CREATE TABLE public.should_fail (id int)'
expect_denied 'ALTER TABLE public.users ADD COLUMN should_fail int'
expect_denied 'TRUNCATE public.users'
expect_denied 'SELECT * FROM public.chat_messages LIMIT 1'
expect_denied 'INSERT INTO public.chat_messages(id,conversation_id,role,content,metadata,created_at) VALUES(1,1,'\''user'\'','\''x'\'','\''{}'\'',now())'
expect_denied 'UPDATE public.chat_conversations SET title=title'
expect_denied 'UPDATE public.audit_logs SET action=action'
expect_denied 'DELETE FROM public.audit_logs'
expect_denied "SELECT nextval('public.chat_messages_id_seq')"
expect_denied 'CREATE ROLE should_fail_role'

# Existing databases may already have widened grants; provisioning must refuse them.
"${owner[@]}" -c 'GRANT UPDATE ON public.audit_logs TO chronoflow_app' >/dev/null
if "${owner[@]}" -v 'app_password=isolated@role:#password' -f /review/scripts/provision-app-role.sql >/dev/null 2>&1; then
  fail 'provisioning accepted a widened append-only audit grant'
fi
"${owner[@]}" -c 'REVOKE UPDATE ON public.audit_logs FROM chronoflow_app' >/dev/null
"${owner[@]}" -c 'GRANT TRUNCATE ON public.users TO chronoflow_app' >/dev/null
if "${owner[@]}" -v 'app_password=isolated@role:#password' -f /review/scripts/provision-app-role.sql >/dev/null 2>&1; then
  fail 'provisioning accepted a TRUNCATE grant'
fi
"${owner[@]}" -c 'REVOKE TRUNCATE ON public.users FROM chronoflow_app' >/dev/null
"${owner[@]}" -c 'ALTER ROLE chronoflow_app CREATEDB' >/dev/null
if "${owner[@]}" -v 'app_password=isolated@role:#password' -f /review/scripts/provision-app-role.sql >/dev/null 2>&1; then
  fail 'provisioning accepted an elevated role attribute'
fi
"${owner[@]}" -c 'ALTER ROLE chronoflow_app NOCREATEDB' >/dev/null
"${owner[@]}" -v 'app_password=isolated@role:#password' -f /review/scripts/provision-app-role.sql >/dev/null

echo 'App database role checks passed'
