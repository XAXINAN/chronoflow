export type Workspace = 'platform' | 'tenant' | 'department';
export type LoginResult = { access_token: string; role: string; workspace: Workspace; tenant: { id: number; code: string | null; name: string } | null };
export type AdminMe = { id: number; username: string; role: string; workspace: Workspace; tenant: { id: number; code: string | null; name: string } | null };

export type PlatformAccount = {
  id: number;
  phone_masked: string;
  nickname: string;
  created_at: string;
  disabled: boolean;
  tenants: { code: string | null; name: string; disabled: boolean }[];
};

export type PlatformAccountDetail = {
  id: number;
  phone_masked: string;
  nickname: string;
  created_at: string;
  disabled: boolean;
  real_name_verified: boolean;
  tenants: { id: number; code: string | null; name: string; disabled: boolean; person_name: string; personnel_number: string }[];
  status_history: AuditRow[];
};

export type PlatformTenant = {
  department_model: boolean;
  id: number;
  code: string | null;
  name: string;
  disabled: boolean;
  created_at: string;
  person_count: number;
  organization_count: number;
  primary_admin_username: string | null;
};

export type PlatformTenantDetail = PlatformTenant & {
  admins: AdminAccountRow[];
  pending_requests: number;
  bound_persons: number;
};

export type AdminAccountRow = { id: number; username: string; role: string; tenant_id: number | null; disabled: boolean };

export type PlatformAdmin = AdminAccountRow;

export type AuditRow = {
  id: number;
  created_at: string;
  actor_admin_id: number | null;
  actor_kind: string;
  tenant_id: number | null;
  action: string;
  target_type: string;
  target_id: string | null;
  result: string;
  reason: string | null;
  detail: Record<string, unknown> | null;
};

export type Organization = { id: number; parent_id: number | null; name: string; disabled: boolean; member_count: number; manager_count: number };

export type PersonMembership = { id: number; organization_id: number; organization_name: string; organization_disabled: boolean; role: 'member' | 'manager' };

export type TenantPerson = {
  id: number;
  name: string;
  personnel_number: string;
  disabled: boolean;
  bound: boolean;
  binding_state: 'bound' | 'pending' | 'unbound';
  is_tenant_admin: boolean;
  memberships: PersonMembership[];
  account: { id: number; phone_masked: string; disabled: boolean } | null;
  created_at: string;
};

export type ImportRow = {
  line: number;
  name: string;
  personnel_number: string;
  organization: string;
  status: 'ok' | 'duplicate' | 'org_missing' | 'error';
  message: string;
  organization_ids: number[];
  organization_names: string[];
};

export type ImportResult = {
  rows: ImportRow[];
  summary: { ok: number; duplicate: number; org_missing: number; error: number; total?: number; created?: number };
};

export type JoinRequestRow = {
  id: number;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  created_at: string;
  reviewed_at: string | null;
  decision_note: string | null;
  reviewer: string | null;
  person: { id: number | null; name: string; personnel_number: string };
  organizations: { id: number; name: string; disabled: boolean }[];
  organizations_in_scope: { id: number; name: string }[];
  applicant: { user_id: number | null; phone_masked: string; nickname: string; created_at: string | null };
};

/**
 * 组织站内通知（`GET /me/organization-notifications`）。
 * Java record 直接序列化，字段为 camelCase；`readAt` 为空表示未读。
 */
export type OrganizationNotification = {
  id: number;
  organizationName: string;
  departmentName: string;
  message: string;
  createdAt: string;
  readAt: string | null;
};
