#!/usr/bin/env bash
# Verify the tenant-scoped relation migration on a disposable PostgreSQL 17
# container: idempotent re-run, cross-tenant rejection, pre-flight abort.
set -euo pipefail
repo_root=$(cd "$(dirname "$0")/.." && pwd)
postgres_image=postgres:17-alpine@sha256:cc4e2396139bef278ab10859a6c70354cdf388d845381a01ca0aadce12f104c0
migration=/review/migrations/20261210_tenant_scoped_relations.sql
container_id=$(docker run -d -e POSTGRES_PASSWORD=isolated-owner-password -e POSTGRES_DB=relation_test \
  -v "$repo_root/database:/review:ro" "$postgres_image")
trap 'docker rm -f "$container_id" >/dev/null' EXIT
for _ in $(seq 1 30); do
  if docker exec "$container_id" psql -U postgres -d relation_test -c 'SELECT 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
owner=(docker exec "$container_id" psql -U postgres -d relation_test -X -v ON_ERROR_STOP=1 -q -tA)
fail() { echo "FAIL: $*" >&2; exit 1; }

"${owner[@]}" -f /review/schema.sql >/dev/null
"${owner[@]}" -f "$migration" >/dev/null
# Re-running must be a no-op.
"${owner[@]}" -f "$migration" >/dev/null

"${owner[@]}" -c "INSERT INTO users(phone,disabled,created_at) VALUES('13900000002',false,now())" >/dev/null
t1=$("${owner[@]}" -c "INSERT INTO tenants(name,slug,code) VALUES('租户一','t-one','TONE') RETURNING id")
t2=$("${owner[@]}" -c "INSERT INTO tenants(name,slug,code) VALUES('租户二','t-two','TTWO') RETURNING id")
o1=$("${owner[@]}" -c "INSERT INTO organizations(tenant_id,name) VALUES($t1,'组织一') RETURNING id")
o2=$("${owner[@]}" -c "INSERT INTO organizations(tenant_id,name) VALUES($t2,'组织二') RETURNING id")
p1=$("${owner[@]}" -c "INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES($t1,'P-1','人员一') RETURNING id")
p2=$("${owner[@]}" -c "INSERT INTO tenant_persons(tenant_id,personnel_number,name) VALUES($t2,'P-2','人员二') RETURNING id")
u1=$("${owner[@]}" -c "SELECT id FROM users WHERE phone='13900000002'")

"${owner[@]}" -c "INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES($t1,$o1,$p1,'member')" >/dev/null
expect_fail() {
  if "${owner[@]}" -c "$1" >/dev/null 2>&1; then fail "database accepted: $1"; fi
}
# Cross-tenant organization and person must both be rejected.
expect_fail "INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES($t2,$o1,$p2,'member')"
expect_fail "INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES($t1,$o1,$p2,'member')"
# Join requests: applicant and reviewer must belong to the request tenant.
"${owner[@]}" -c "INSERT INTO join_requests(tenant_id,person_id,user_id,status) VALUES($t1,$p1,$u1,'pending')" >/dev/null
expect_fail "INSERT INTO join_requests(tenant_id,person_id,user_id,status) VALUES($t2,$p1,$u1,'pending')"
expect_fail "INSERT INTO join_requests(tenant_id,person_id,user_id,status,reviewed_by_person_id) VALUES($t1,$p1,$u1,'approved',$p2)"

# Pre-flight: a legacy write that bypassed the constraints must abort the
# migration with a clear message and leave the data untouched.
"${owner[@]}" -c "ALTER TABLE organization_memberships DROP CONSTRAINT organization_memberships_tenant_organization_fk" >/dev/null
"${owner[@]}" -c "INSERT INTO organization_memberships(tenant_id,organization_id,person_id,role) VALUES($t2,$o1,$p2,'member')" >/dev/null
set +e
output=$("${owner[@]}" -f "$migration" 2>&1)
status=$?
set -e
[[ $status -ne 0 ]] || fail 'migration accepted a cross-tenant organization membership'
grep -q 'cross-tenant or dangling relations found' <<<"$output" || fail "unexpected migration error: $output"

# Rollback is documented and must work.
"${owner[@]}" -c "ALTER TABLE organization_memberships DROP CONSTRAINT organization_memberships_tenant_person_fk;
ALTER TABLE join_requests DROP CONSTRAINT join_requests_tenant_person_fk;
ALTER TABLE join_requests DROP CONSTRAINT join_requests_tenant_reviewer_person_fk;" >/dev/null
count=$("${owner[@]}" -c "SELECT count(*) FROM pg_constraint WHERE conname IN ('organization_memberships_tenant_organization_fk','organization_memberships_tenant_person_fk','join_requests_tenant_person_fk','join_requests_tenant_reviewer_person_fk')")
[[ "$count" == "0" ]] || fail "rollback left $count composite constraints"

echo 'Tenant-scoped relation checks passed'
