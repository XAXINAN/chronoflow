export type Recurrence = { interval: number; unit: 'day' | 'week' | 'month' | 'year'; end_type: 'never' | 'date' | 'count'; end_value?: string | number };
export type AttachmentItem = {
  id: number;
  file_name: string;
  content_type: string;
  size_bytes: number;
  image: boolean;
  /** 短期签名地址；存储未配置或签名失败时为 null。 */
  url: string | null;
  created_at: string;
};
export type EventItem = {
  id: number; user_id: number; title: string; start_at: string; notes?: string | null;
  place_name?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null;
  recurrence?: Recurrence | null; reminder_minutes?: number | null; skipped_dates: string[];
  attachments?: AttachmentItem[];
  organization_name?: string;
};
export type TodoItem = {
  id: number; user_id: number; title: string; completed: boolean;
  due_at?: string | null; place_name?: string | null;
  latitude?: number | null; longitude?: number | null;
  attachments?: AttachmentItem[];
};
export type ChatConversation = {
  id: number; title: string; updated_at: string; message_count: number;
  context_tokens: number; context_window_tokens: number; context_usage_percent: number;
  compacted_message_count: number; last_compacted_at: string | null;
};
export type ChatToolCall = { id: string; name: string; status: 'started' | 'delta' | 'completed' | 'failed'; input?: unknown; output?: unknown };
export type ChatToolCallAudit = { id: string; tool_name: string; status: ChatToolCall['status']; arguments: unknown; result_summary: string | null; error_message: string | null };
export type ChatMessageItem = { id: number; role: 'user' | 'assistant'; content: string; metadata: { reasoning?: string[]; toolCallIds?: string[] }; created_at: string };

/** 已加入的租户（/auth/me 的 tenant 字段）。 */
export type TenantProfile = {
  tenant_code: string;
  tenant_name: string;
  person_name: string;
  personnel_number: string;
  organizations: string[];
};

export type AccountProfile = {
  id: number;
  phone: string;
  nickname: string;
  nickname_change_available_at: string | null;
  avatar_url: string | null;
  email: string | null;
  real_name_verified: boolean;
  real_name_configured: boolean;
  real_name_status: 'verified' | 'pending' | 'unverified';
  real_name: string | null;
  real_name_id_number_masked: string | null;
  /** 当前生效的租户身份；未加入任何租户时为 null。 */
  tenant?: TenantProfile | null;
};

export type JoinLookupResult = {
  lookup_token: string;
  tenant_code: string;
  tenant_name: string;
  masked_name: string;
  personnel_number_masked: string;
  organizations: string[];
  binding: 'available' | 'pending' | 'already_bound' | 'bound_elsewhere' | 'disabled';
  message: string;
};

export type JoinRequestItem = {
  id: number;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  tenant_code: string | null;
  tenant_name: string | null;
  created_at: string;
  reviewed_at: string | null;
  decision_note: string | null;
};

export type MyTenant = {
  tenant_id: number;
  code: string | null;
  name: string;
  disabled: boolean;
  person_name: string;
  personnel_number: string;
  tenant_roles: string[];
  memberships: { organization_id: number; organization_name: string; organization_disabled: boolean; role: 'member' | 'manager' }[];
};
