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
};
export type TodoItem = {
  id: number; user_id: number; title: string; completed: boolean;
  due_at?: string | null; place_name?: string | null;
  latitude?: number | null; longitude?: number | null;
  attachments?: AttachmentItem[];
};

export type AccountProfile = {
  id: number;
  chronoflow_number: string;
  chronoflow_number_change_available_at: string | null;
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
};
