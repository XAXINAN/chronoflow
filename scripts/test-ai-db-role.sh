#!/usr/bin/env bash
# Run against a disposable PostgreSQL container; never touches a configured database.
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
container_id=$(docker run -d -e POSTGRES_PASSWORD=isolated-owner-password -e POSTGRES_DB=role_test \
  -v "$repo_root/database:/review:ro" postgres:17-alpine@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0)
trap 'docker rm -f "$container_id" >/dev/null' EXIT
for _ in $(seq 1 30); do
  if docker exec "$container_id" psql -U postgres -d role_test -c 'SELECT 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
owner=(docker exec "$container_id" psql -U postgres -d role_test -X -v ON_ERROR_STOP=1 -q)
role=(docker exec -e 'PGPASSWORD=isolated@role:#password' "$container_id" psql -h 127.0.0.1 -U chronoflow_ai -d role_test -X -v ON_ERROR_STOP=1 -q)
"${owner[@]}" -f /review/schema.sql >/dev/null
if "${owner[@]}" -v 'ai_password=' -f /review/scripts/provision-ai-role.sql >/dev/null 2>&1; then
  echo 'Provisioning unexpectedly accepted an empty password' >&2; exit 1
fi
docker exec -e 'AI_DB_PASSWORD=isolated@role:#password' "$container_id" psql -U postgres -d role_test -X -v ON_ERROR_STOP=1 -q -f /review/scripts/provision-ai-role.sql
"${owner[@]}" -v 'ai_password=isolated@role:#password' -f /review/scripts/provision-ai-role.sql
"${role[@]}" -c 'SELECT id, disabled FROM users LIMIT 1' >/dev/null
"${owner[@]}" -c 'SELECT phone FROM users LIMIT 1; SELECT * FROM events LIMIT 1' >/dev/null
if "${role[@]}" -c 'SELECT phone FROM users LIMIT 1' >/dev/null 2>&1; then
  echo 'AI role unexpectedly reads user phone numbers' >&2; exit 1
fi
if "${role[@]}" -c 'SELECT * FROM events LIMIT 1' >/dev/null 2>&1; then
  echo 'AI role unexpectedly reads events' >&2; exit 1
fi
for table in user_phone_fragments email_bindings sms_outbox event_batch_requests; do
  if "${role[@]}" -c "SELECT * FROM $table LIMIT 1" >/dev/null 2>&1; then
    echo "AI role unexpectedly reads $table" >&2; exit 1
  fi
done
if "${role[@]}" -c 'SELECT phone_index FROM users LIMIT 1' >/dev/null 2>&1; then
  echo 'AI role unexpectedly reads contact lookup indexes' >&2; exit 1
fi
"${owner[@]}" -c 'GRANT SELECT ON users TO chronoflow_ai'
if "${owner[@]}" -v 'ai_password=isolated@role:#password' -f /review/scripts/provision-ai-role.sql >/dev/null 2>&1; then
  echo 'Provisioning unexpectedly accepted broad existing user access' >&2; exit 1
fi
"${owner[@]}" -c 'REVOKE SELECT ON users FROM chronoflow_ai; GRANT SELECT(phone) ON users TO PUBLIC'
if "${owner[@]}" -v 'ai_password=isolated@role:#password' -f /review/scripts/provision-ai-role.sql >/dev/null 2>&1; then
  echo 'Provisioning unexpectedly accepted PUBLIC access to phone numbers' >&2; exit 1
fi
"${owner[@]}" -c 'REVOKE SELECT(phone) ON users FROM PUBLIC; ALTER ROLE chronoflow_ai BYPASSRLS'
if "${owner[@]}" -v 'ai_password=isolated@role:#password' -f /review/scripts/provision-ai-role.sql >/dev/null 2>&1; then
  echo 'Provisioning unexpectedly accepted an elevated role' >&2; exit 1
fi
echo 'AI database role checks passed' 
