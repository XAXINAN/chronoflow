export type Workspace = 'platform';
export type AdminRole = 'super_admin' | 'platform_admin';
export type LoginResult = { access_token: string; role: AdminRole; workspace: Workspace };
export type AdminMe = { id: number; username: string; role: AdminRole; workspace: Workspace };

export type PageResponse<T> = { total: number; items: T[] };

export type PlatformAccount = {
  id: number;
  chronoflow_number: string;
  phone_masked: string;
  nickname: string;
  created_at: string;
  disabled: boolean;
};

/** 账号详情里的状态变更记录：与审计列表同源，但后端未返回 actor_admin_id。 */
export type AccountStatusHistoryRow = {
  id: number;
  created_at: string;
  actor_kind: string;
  action: string;
  target_type: string;
  target_id: string | null;
  result: string;
  reason: string | null;
  detail: unknown;
};

export type PlatformAccountDetail = {
  id: number;
  chronoflow_number: string;
  phone_masked: string;
  nickname: string;
  created_at: string;
  disabled: boolean;
  real_name_verified: boolean;
  status_history: AccountStatusHistoryRow[];
};

export type AccountStatusRequest = { disabled: boolean; reason: string };

export type AdminAccountRow = { id: number; username: string; role: AdminRole; disabled: boolean };

export type PlatformAdmin = AdminAccountRow;

export type CreateAdminRequest = { username: string; password: string };

export type PlatformAdminStatusRequest = { disabled: boolean; reason: string };

export type AuditRow = {
  id: number;
  created_at: string;
  actor_admin_id: number | null;
  actor_kind: string;

  action: string;
  target_type: string;
  target_id: string | null;
  result: string;
  reason: string | null;
  detail: Record<string, unknown> | null;
};
