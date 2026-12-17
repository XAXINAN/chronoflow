export type IdentityClaimType = 'department' | 'tenant';

/** The two identity types have different public identifiers and API contracts. */
export function identityClaimRequest(type: IdentityClaimType, tenant: string, department: string, number: string, password: string) {
  const tenantCode = tenant.trim();
  const personnelNumber = number.trim();
  const departmentText = department.trim();
  const departmentId = Number(departmentText);
  if (!tenantCode || !personnelNumber || !password || (type === 'department' && (!/^\d+$/.test(departmentText) || !Number.isSafeInteger(departmentId) || departmentId < 1))) return null;
  if (type === 'tenant') return { path: '/me/tenant-administrators/claim', body: { tenant_code: tenantCode, personnel_number: personnelNumber, password } };
  return { path: '/me/department-accounts/claim', body: { organization_id: tenantCode, department_id: departmentId, personnel_number: personnelNumber, password } };
}
