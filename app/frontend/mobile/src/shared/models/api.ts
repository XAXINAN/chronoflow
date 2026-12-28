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
  id: number; user_id: number; title: string; start_at?: string | null; end_at?: string | null; notes?: string | null;
  place_name?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null;
  recurrence?: Recurrence | null; reminder_minutes?: number | null; skipped_dates: string[];
  attachments?: AttachmentItem[];
  /** 跨视图展示来源；个人接口返回的条目省略该字段。 */
  source?: 'personal' | 'group';
  group_id?: number;
  group_name?: string;
  group_event_id?: number;
  occurrence_date?: string;
  group_recurring?: boolean;
  can_manage?: boolean;
  my_read?: boolean;
};
export type TodoItem = {
  id: number; user_id: number; title: string; completed: boolean;
  due_at?: string | null; place_name?: string | null;
  latitude?: number | null; longitude?: number | null;
  attachments?: AttachmentItem[];
  source?: 'personal' | 'group';
  group_id?: number;
  group_name?: string;
  group_todo_id?: number;
  can_manage?: boolean;
  in_audience?: boolean;
  can_complete?: boolean;
  my_read?: boolean;
  feedback?: string | null;
  return_reason?: string | null;
};

export type GroupRole = 'owner' | 'admin' | 'member';
export type GroupJoinMode = 'direct' | 'approval';

export type GroupSummary = {
  id: number;
  owner_id: number;
  name: string;
  description: string | null;
  join_mode: GroupJoinMode;
  avatar_url: string | null;
  role: GroupRole | null;
  member_count: number;
  admin_count: number;
  latest_announcement: string | null;
  invite_code: string | null;
  qr_payload: string | null;
  push_enabled: boolean;
  created_at: string;
};

export type GroupMember = {
  user_id: number;
  chronoflow_number: string | null;
  nickname: string;
  avatar_url: string | null;
  role: GroupRole;
  status: 'active' | 'left' | 'removed';
  joined_at: string;
  ever_removed: boolean;
};

export type GroupAnnouncement = {
  id: number;
  group_id: number;
  author_id: number | null;
  author_nickname: string;
  content: string;
  created_at: string;
  updated_at: string;
};

export type GroupInvitation = {
  id: number;
  group_id: number;
  group_name: string;
  group_avatar_url: string | null;
  inviter_id: number;
  inviter_nickname: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  created_at: string;
};

export type GroupJoinRequest = {
  id: number;
  group_id: number;
  group_name: string;
  user_id: number;
  nickname: string;
  chronoflow_number: string | null;
  avatar_url: string | null;
  source: 'code' | 'qr' | 'invite' | 'rejoin';
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
};

export type GroupInviteCode = { invite_code: string; version: number; qr_payload: string };
export type GroupJoinResult = { status: 'joined' | 'pending'; group_id: number; group_name: string; request_id: number | null };

export type GroupEventItem = {
  id: number;
  group_id: number;
  group_name: string;
  can_manage: boolean;
  in_audience: boolean;
  publisher_id: number | null;
  title: string;
  start_at: string | null;
  end_at: string | null;
  notes: string | null;
  place_name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  recurrence: Recurrence | null;
  occurrence_date: string;
  recurring: boolean;
  default_reminder_minutes: number | null;
  my_reminder_minutes: number | null;
  my_reminder_enabled: boolean;
  audience_mode: 'all' | 'selected';
  member_ids: number[] | null;
  attachments: AttachmentItem[];
  my_read: boolean;
};

export type GroupEventReadMember = {
  user_id: number;
  chronoflow_number: string | null;
  nickname: string;
  avatar_url: string | null;
  member_status: 'active' | 'left' | 'removed' | null;
  read: boolean;
  read_at: string | null;
  read_reminded_at: string | null;
  read_history: string[];
};

export type GroupEventReadStatus = {
  group_event_id: number;
  occurrence_date: string;
  read_count: number;
  unread_count: number;
  members: GroupEventReadMember[];
};

export type GroupTodoItem = {
  id: number;
  group_id: number;
  group_name: string;
  can_manage: boolean;
  publisher_id: number | null;
  title: string;
  due_at: string | null;
  place_name: string | null;
  latitude: number | null;
  longitude: number | null;
  audience_mode: 'all' | 'selected';
  member_ids: number[] | null;
  attachments: AttachmentItem[];
  in_audience: boolean;
  can_complete: boolean;
  my_read: boolean;
  completed: boolean;
  completed_at: string | null;
  feedback: string | null;
  feedback_at: string | null;
  return_reason: string | null;
  returned_at: string | null;
  read_count: number | null;
  completed_count: number | null;
  recipient_count: number | null;
};

export type GroupTodoMemberState = {
  user_id: number;
  chronoflow_number: string | null;
  nickname: string;
  avatar_url: string | null;
  member_status: 'active' | 'left' | 'removed' | null;
  read: boolean;
  read_at: string | null;
  read_reminded_at: string | null;
  completed: boolean;
  completed_at: string | null;
  completed_reminded_at: string | null;
  feedback: string | null;
  feedback_at: string | null;
  return_reason: string | null;
  returned_at: string | null;
  can_complete: boolean;
};

export type GroupTodoProgress = {
  group_todo_id: number;
  recipient_count: number;
  read_count: number;
  completed_count: number;
  members: GroupTodoMemberState[];
};

export type GroupNotification = {
  id: number;
  group_id: number | null;
  kind: string;
  reference_type: string | null;
  reference_id: string | null;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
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
