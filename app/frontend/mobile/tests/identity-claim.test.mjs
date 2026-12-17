import assert from 'node:assert/strict';
import { identityClaimRequest } from '../src/features/tenants/identityClaim.ts';

assert.deepEqual(identityClaimRequest('tenant', ' T123 ', '', ' A01 ', ' secret '), {
  path: '/me/tenant-administrators/claim',
  body: { tenant_code: 'T123', personnel_number: 'A01', password: ' secret ' },
});
assert.deepEqual(identityClaimRequest('department', ' T123 ', ' 42 ', ' A01 ', 'secret'), {
  path: '/me/department-accounts/claim',
  body: { organization_id: 'T123', department_id: 42, personnel_number: 'A01', password: 'secret' },
});
for (const department of ['', '0', '-1', '1.5', '9007199254740992']) {
  assert.equal(identityClaimRequest('department', 'T123', department, 'A01', 'secret'), null);
}
assert.equal(identityClaimRequest('tenant', '', '', 'A01', 'secret'), null);
assert.equal(identityClaimRequest('tenant', 'T123', '', '', 'secret'), null);
assert.equal(identityClaimRequest('tenant', 'T123', '', 'A01', ''), null);
