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

# Audit the guards themselves, not only the contents of an empty database.
audit=(docker exec "$container_id" psql -U postgres -d role_test -X -v ON_ERROR_STOP=1 -q -tA -f /review/scripts/audit-sensitive-storage.sql)
assert_audit_guards() {
  local output
  output=$("${audit[@]}")
  printf '%s\n' "$output" | grep -Fxq "missing_or_unvalidated_encryption_checks|$1" || fail 'unexpected encrypted-check audit result'
  printf '%s\n' "$output" | grep -Fxq "missing_encryption_not_null|$2" || fail 'unexpected not-null audit result'
}
# First-version schema only: no incremental migration files are applied.
assert_audit_guards 0 0

if "${owner[@]}" -v 'app_password=' -f /review/scripts/provision-app-role.sql >/dev/null 2>&1; then
  fail 'provisioning accepted an empty password'
fi
docker exec -e 'APP_DB_PASSWORD=isolated@role:#password' "$container_id" \
  psql -U postgres -d role_test -X -v ON_ERROR_STOP=1 -q -f /review/scripts/provision-app-role.sql >/dev/null
# Re-running on an existing database must be harmless (upgrade path).
"${owner[@]}" -v 'app_password=isolated@role:#password' -f /review/scripts/provision-app-role.sql >/dev/null

# Business paths used by the Java mappers, including serial/identity sequences.
"${app[@]}" -c "INSERT INTO users(phone,phone_index,chronoflow_number,disabled,created_at) VALUES('cf1.test.test',repeat('0',64),'test_account',false,now())" >/dev/null
"${app[@]}" -c "INSERT INTO events(user_id,title,start_at,skipped_dates,created_at,updated_at,protected_payload) VALUES((SELECT id FROM users LIMIT 1),'',now(),'[]',now(),now(),'cf1.test.test')" >/dev/null
"${app[@]}" -c "INSERT INTO todos(user_id,title,completed,created_at,protected_payload) VALUES((SELECT id FROM users LIMIT 1),'',false,now(),'cf1.test.test')" >/dev/null
"${app[@]}" -c "INSERT INTO verification_challenges(subject_key,code_hash,expires_at,attempts) VALUES('subject','hash',now()+interval '5 minutes',0)" >/dev/null
"${app[@]}" -c "INSERT INTO audit_logs(actor_kind,action,target_type,result,created_at) VALUES('user','test.action','test','success',now())" >/dev/null
"${app[@]}" -c "UPDATE users SET nickname='新昵称' WHERE phone_index=repeat('0',64) RETURNING nickname" | grep -qx '新昵称' || fail 'business update did not affect the expected account'
"${app[@]}" -c "INSERT INTO user_phone_fragments(user_id,fragment_index) VALUES((SELECT id FROM users LIMIT 1),repeat('1',64))" >/dev/null
"${app[@]}" -c "SELECT current_user" | grep -qx 'chronoflow_app' || fail 'app connection is not using chronoflow_app'

# Account deletion path from ProfileMapper: delete AI rows without read access to them.

# Runtime role must not be able to change structure or modify append-only audit data.
expect_denied 'CREATE TABLE public.should_fail (id int)'
expect_denied 'ALTER TABLE public.users ADD COLUMN should_fail int'
expect_denied 'TRUNCATE public.users'
expect_denied 'UPDATE public.audit_logs SET action=action'
expect_denied 'DELETE FROM public.audit_logs'
expect_denied 'CREATE ROLE should_fail_role'

# The audit-purge SECURITY DEFINER function must not be executable by the runtime role.
"${app[@]}" -c "SELECT has_function_privilege(current_user,'public.purge_platform_audits_batch(timestamptz, integer)','EXECUTE')" | grep -qx 'f' \
  || fail 'app role has EXECUTE on purge_platform_audits_batch'
expect_denied "SELECT public.purge_platform_audits_batch(now() - interval '2 years', 1)"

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
