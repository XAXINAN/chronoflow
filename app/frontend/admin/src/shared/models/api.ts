export type Workspace = 'platform';
export type LoginResult = { access_token: string; role: string; workspace: Workspace };
export type AdminMe = { id: number; username: string; role: string; workspace: Workspace };

export type PlatformAccount = {
  id: number;
  phone_masked: string;
  nickname: string;
  created_at: string;
  disabled: boolean;
};

export type PlatformAccountDetail = {
  id: number;
  phone_masked: string;
  nickname: string;
  created_at: string;
  disabled: boolean;
  real_name_verified: boolean;
  status_history: AuditRow[];
};

export type AdminAccountRow = { id: number; username: string; role: string; disabled: boolean };

export type PlatformAdmin = AdminAccountRow;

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
