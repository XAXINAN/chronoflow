import { api, apiPage, ApiError } from '../../shared/services/api';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_FETCHES, collectPages } from '../../shared/domain/pagination';
import type {
  EventItem,
  GroupAnnouncement,
  GroupEventItem,
  GroupEventReadStatus,
  GroupInvitation,
  GroupInviteCode,
  GroupJoinMode,
  GroupJoinRequest,
  GroupJoinResult,
  GroupMember,
  GroupNotification,
  GroupRole,
  GroupSummary,
  GroupTodoItem,
  GroupTodoMemberState,
  GroupTodoProgress,
  Recurrence,
  TodoItem,
} from '../../shared/models/api';
import { pickAttachmentImages, uploadAttachment } from '../../shared/services/attachments';
import type { GroupPushPlatform } from './groupPush';

const encode = (value: string | number) => encodeURIComponent(String(value));

function pagePath(path: string, offset: number, limit = DEFAULT_PAGE_LIMIT, extra?: string) {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  return `${path}?${query.toString()}${extra ? `&${extra}` : ''}`;
}

async function loadPages<T extends { id: number }>(token: string, path: string): Promise<T[]> {
  const result = await collectPages<T>(async offset => {
    const { data, page } = await apiPage<T[]>(
      pagePath(path, offset),
      token,
      {},
      { offset, limit: DEFAULT_PAGE_LIMIT },
    );
    return { items: data, hasMore: page.hasMore, offset };
  }, { maxPages: MAX_PAGE_FETCHES });
  return result.items;
}

async function loadEventPages(token: string, path: string): Promise<GroupEventItem[]> {
  const items: GroupEventItem[] = [];
  let offset = 0;
  for (let pageIndex = 0; pageIndex < MAX_PAGE_FETCHES; pageIndex += 1) {
    const { data, page } = await apiPage<GroupEventItem[]>(
      pagePath(path, offset),
      token,
      {},
      { offset, limit: DEFAULT_PAGE_LIMIT },
    );
    items.push(...data);
    if (!page.hasMore || data.length === 0) break;
    offset += data.length;
  }
  return items;
}

function optionalGroupLoad<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch(error => {
    if (error instanceof ApiError && error.status === 404) return fallback;
    throw error;
  });
}

export function loadGroupEventsForViews(token: string): Promise<GroupEventItem[]> {
  return optionalGroupLoad(loadEventPages(token, '/groups/events'), []);
}

export function loadGroupTodosForViews(token: string): Promise<GroupTodoItem[]> {
  return optionalGroupLoad(loadPages<GroupTodoItem>(token, '/groups/todos'), []);
}

export function groupEventAsCalendarItem(event: GroupEventItem): EventItem {
  return {
    id: event.id,
    source: 'group',
    user_id: event.publisher_id ?? 0,
    title: event.title,
    start_at: event.start_at,
    end_at: event.end_at,
    notes: event.notes,
    place_name: event.place_name,
    address: event.address,
    latitude: event.latitude,
    longitude: event.longitude,
    // 群日程已经由服务端展开成单次 occurrence，不能再让本地重复规则二次展开。
    recurrence: null,
    reminder_minutes: event.in_audience && event.my_reminder_enabled ? event.my_reminder_minutes : null,
    skipped_dates: [],
    attachments: event.attachments,
    group_id: event.group_id,
    group_name: event.group_name,
    group_event_id: event.id,
    occurrence_date: event.occurrence_date,
    group_recurring: event.recurring,
    can_manage: event.can_manage,
    my_read: event.my_read,
  };
}

export function groupTodoAsTodoItem(todo: GroupTodoItem): TodoItem {
  return {
    id: todo.id,
    source: 'group',
    user_id: todo.publisher_id ?? 0,
    title: todo.title,
    completed: todo.completed,
    due_at: todo.due_at,
    place_name: todo.place_name,
    latitude: todo.latitude,
    longitude: todo.longitude,
    attachments: todo.attachments,
    group_id: todo.group_id,
    group_name: todo.group_name,
    group_todo_id: todo.id,
    can_manage: todo.can_manage,
    in_audience: todo.in_audience,
    can_complete: todo.can_complete,
    my_read: todo.my_read,
    feedback: todo.feedback,
    return_reason: todo.return_reason,
  };
}

export function listGroups(token: string): Promise<GroupSummary[]> {
  return loadPages<GroupSummary>(token, '/groups');
}

export function loadGroupsForViews(token: string): Promise<GroupSummary[]> {
  return optionalGroupLoad(listGroups(token), []);
}

export function getGroup(token: string, groupId: number): Promise<GroupSummary> {
  return api<GroupSummary>(`/groups/${groupId}`, token);
}

export type GroupDraft = {
  name: string;
  description?: string | null;
  join_mode: GroupJoinMode;
  announcement?: string | null;
  avatar_attachment_id?: number | null;
};

export function createGroup(token: string, input: GroupDraft): Promise<GroupSummary> {
  return api<GroupSummary>('/groups', token, { method: 'POST', body: JSON.stringify(input) });
}

export function updateGroup(token: string, groupId: number, input: GroupDraft): Promise<GroupSummary> {
  return api<GroupSummary>(`/groups/${groupId}`, token, { method: 'PUT', body: JSON.stringify(input) });
}

export function updateGroupAvatar(token: string, groupId: number, attachmentId: number): Promise<GroupSummary> {
  return api<GroupSummary>(`/groups/${groupId}/avatar`, token, {
    method: 'PUT',
    body: JSON.stringify({ attachment_id: attachmentId }),
  });
}

export function dissolveGroup(token: string, groupId: number): Promise<{ deleted: boolean }> {
  return api(`/groups/${groupId}`, token, { method: 'DELETE' });
}

export function getGroupInviteCode(token: string, groupId: number): Promise<GroupInviteCode> {
  return api<GroupInviteCode>(`/groups/${groupId}/invite-code`, token);
}

export function resetGroupInviteCode(token: string, groupId: number): Promise<GroupInviteCode> {
  return api<GroupInviteCode>(`/groups/${groupId}/invite-code/reset`, token, { method: 'POST' });
}

export function joinGroupByCode(token: string, inviteCode: string, source: 'code' | 'qr' = 'code'): Promise<GroupJoinResult> {
  return api<GroupJoinResult>('/groups/join', token, {
    method: 'POST',
    body: JSON.stringify({ invite_code: inviteCode.trim(), source }),
  });
}

export function inviteUserByNumber(token: string, groupId: number, chronoflowNumber: string): Promise<GroupInvitation> {
  return api<GroupInvitation>(`/groups/${groupId}/invitations`, token, {
    method: 'POST',
    body: JSON.stringify({ chronoflow_number: chronoflowNumber.trim() }),
  });
}

export function listInvitations(token: string): Promise<GroupInvitation[]> {
  return loadPages<GroupInvitation>(token, '/groups/invitations');
}

export function loadInvitationsForViews(token: string): Promise<GroupInvitation[]> {
  return optionalGroupLoad(listInvitations(token), []);
}

export function acceptInvitation(token: string, invitationId: number): Promise<GroupJoinResult> {
  return api<GroupJoinResult>(`/groups/invitations/${invitationId}/accept`, token, { method: 'POST' });
}

export function declineInvitation(token: string, invitationId: number): Promise<{ deleted: boolean }> {
  return api(`/groups/invitations/${invitationId}/decline`, token, { method: 'POST' });
}

export function listJoinRequests(token: string, groupId: number, status = 'pending'): Promise<GroupJoinRequest[]> {
  return collectPages<GroupJoinRequest>(async offset => {
    const { data, page } = await apiPage<GroupJoinRequest[]>(
      pagePath(`/groups/${groupId}/join-requests`, offset, DEFAULT_PAGE_LIMIT, `status=${encode(status)}`),
      token,
      {},
      { offset, limit: DEFAULT_PAGE_LIMIT },
    );
    return { items: data, hasMore: page.hasMore, offset };
  }).then(result => result.items);
}

export function approveJoinRequest(token: string, groupId: number, requestId: number): Promise<GroupJoinRequest> {
  return api<GroupJoinRequest>(`/groups/${groupId}/join-requests/${requestId}/approve`, token, { method: 'POST' });
}

export function rejectJoinRequest(token: string, groupId: number, requestId: number): Promise<GroupJoinRequest> {
  return api<GroupJoinRequest>(`/groups/${groupId}/join-requests/${requestId}/reject`, token, { method: 'POST' });
}

export async function listGroupMembers(token: string, groupId: number, includeInactive = false): Promise<GroupMember[]> {
  const items: GroupMember[] = [];
  let offset = 0;
  for (let pageIndex = 0; pageIndex < MAX_PAGE_FETCHES; pageIndex += 1) {
    const query = pagePath(`/groups/${groupId}/members`, offset, DEFAULT_PAGE_LIMIT,
      includeInactive ? 'include_inactive=true' : undefined);
    const { data, page } = await apiPage<GroupMember[]>(
      query,
      token,
      {},
      { offset, limit: DEFAULT_PAGE_LIMIT },
    );
    items.push(...data);
    if (!page.hasMore || data.length === 0) break;
    offset += data.length;
  }
  return items;
}

export function setGroupMemberRole(token: string, groupId: number, userId: number, role: Exclude<GroupRole, 'owner'>): Promise<GroupMember> {
  return api<GroupMember>(`/groups/${groupId}/members/${userId}/role`, token, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
}

export function removeGroupMember(token: string, groupId: number, userId: number): Promise<{ deleted: boolean }> {
  return api(`/groups/${groupId}/members/${userId}`, token, { method: 'DELETE' });
}

export function leaveGroup(token: string, groupId: number): Promise<{ deleted: boolean }> {
  return api(`/groups/${groupId}/leave`, token, { method: 'POST' });
}

export function transferGroupOwner(token: string, groupId: number, userId: number): Promise<GroupMember> {
  return api<GroupMember>(`/groups/${groupId}/transfer-owner`, token, {
    method: 'POST',
    body: JSON.stringify({ user_id: userId }),
  });
}

export function listGroupAnnouncements(token: string, groupId: number): Promise<GroupAnnouncement[]> {
  return loadPages<GroupAnnouncement>(token, `/groups/${groupId}/announcements`);
}

export function createGroupAnnouncement(token: string, groupId: number, content: string): Promise<GroupAnnouncement> {
  return api<GroupAnnouncement>(`/groups/${groupId}/announcements`, token, {
    method: 'POST',
    body: JSON.stringify({ content }),
  });
}

export function updateGroupAnnouncement(token: string, groupId: number, announcementId: number, content: string): Promise<GroupAnnouncement> {
  return api<GroupAnnouncement>(`/groups/${groupId}/announcements/${announcementId}`, token, {
    method: 'PUT',
    body: JSON.stringify({ content }),
  });
}

export function deleteGroupAnnouncement(token: string, groupId: number, announcementId: number): Promise<{ deleted: boolean }> {
  return api(`/groups/${groupId}/announcements/${announcementId}`, token, { method: 'DELETE' });
}

export type GroupEventDraft = {
  title: string;
  start_at?: string | null;
  end_at?: string | null;
  notes?: string | null;
  place_name?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  recurrence?: Recurrence | null;
  reminder_minutes?: number | null;
  audience_mode: 'all' | 'selected';
  member_ids?: number[];
  attachment_ids?: number[];
};

export function listGroupEvents(token: string, groupId?: number): Promise<GroupEventItem[]> {
  return loadEventPages(token, groupId ? `/groups/${groupId}/events` : '/groups/events');
}

export function getGroupEvent(token: string, eventId: number, occurrenceDate: string): Promise<GroupEventItem> {
  return api<GroupEventItem>(`/groups/events/${eventId}?occurrence_date=${encode(occurrenceDate)}`, token);
}

export function createGroupEvent(token: string, groupId: number, input: GroupEventDraft): Promise<GroupEventItem> {
  return api<GroupEventItem>(`/groups/${groupId}/events`, token, { method: 'POST', body: JSON.stringify(input) });
}

export function updateGroupEvent(
  token: string,
  eventId: number,
  input: GroupEventDraft,
  scope: 'occurrence' | 'following' | 'series',
  occurrenceDate?: string,
): Promise<GroupEventItem> {
  const query = new URLSearchParams({ scope });
  if (occurrenceDate) query.set('occurrence_date', occurrenceDate);
  return api<GroupEventItem>(`/groups/events/${eventId}?${query.toString()}`, token, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteGroupEvent(
  token: string,
  eventId: number,
  scope: 'occurrence' | 'following' | 'series',
  occurrenceDate?: string,
): Promise<{ deleted: boolean }> {
  const query = new URLSearchParams({ scope });
  if (occurrenceDate) query.set('occurrence_date', occurrenceDate);
  return api(`/groups/events/${eventId}?${query.toString()}`, token, { method: 'DELETE' });
}

export function markGroupEventRead(token: string, eventId: number, occurrenceDate: string): Promise<GroupEventItem> {
  return api<GroupEventItem>(`/groups/events/${eventId}/read?occurrence_date=${encode(occurrenceDate)}`, token, { method: 'POST' });
}

export function getGroupEventReadStatus(token: string, eventId: number, occurrenceDate: string): Promise<GroupEventReadStatus> {
  return api<GroupEventReadStatus>(`/groups/events/${eventId}/read-status?occurrence_date=${encode(occurrenceDate)}`, token);
}

export function nudgeGroupEvent(token: string, eventId: number, occurrenceDate: string): Promise<GroupEventReadStatus> {
  return api<GroupEventReadStatus>(`/groups/events/${eventId}/nudge?occurrence_date=${encode(occurrenceDate)}`, token, { method: 'POST' });
}

export function setGroupEventReminder(
  token: string,
  eventId: number,
  occurrenceDate: string,
  enabled: boolean,
  reminderMinutes?: number | null,
): Promise<GroupEventItem> {
  return api<GroupEventItem>(`/groups/events/${eventId}/reminder`, token, {
    method: 'PUT',
    body: JSON.stringify({ occurrence_date: occurrenceDate, enabled, reminder_minutes: reminderMinutes ?? null }),
  });
}

export type GroupTodoDraft = {
  title: string;
  due_at?: string | null;
  place_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  audience_mode: 'all' | 'selected';
  member_ids?: number[];
  attachment_ids?: number[];
  reset_completion?: boolean;
};

export function listGroupTodos(token: string, groupId?: number): Promise<GroupTodoItem[]> {
  const path = groupId ? `/groups/${groupId}/todos` : '/groups/todos';
  return loadPages<GroupTodoItem>(token, path);
}

export function getGroupTodo(token: string, todoId: number): Promise<GroupTodoItem> {
  return api<GroupTodoItem>(`/groups/todos/${todoId}`, token);
}

export function createGroupTodo(token: string, groupId: number, input: GroupTodoDraft): Promise<GroupTodoItem> {
  return api<GroupTodoItem>(`/groups/${groupId}/todos`, token, { method: 'POST', body: JSON.stringify(input) });
}

export function updateGroupTodo(token: string, todoId: number, input: GroupTodoDraft): Promise<GroupTodoItem> {
  return api<GroupTodoItem>(`/groups/todos/${todoId}`, token, { method: 'PUT', body: JSON.stringify(input) });
}

export function deleteGroupTodo(token: string, todoId: number): Promise<{ deleted: boolean }> {
  return api(`/groups/todos/${todoId}`, token, { method: 'DELETE' });
}

export function markGroupTodoRead(token: string, todoId: number): Promise<GroupTodoItem> {
  return api<GroupTodoItem>(`/groups/todos/${todoId}/read`, token, { method: 'POST' });
}

export function setGroupTodoCompleted(token: string, todoId: number, completed: boolean): Promise<GroupTodoItem> {
  return api<GroupTodoItem>(`/groups/todos/${todoId}/state`, token, {
    method: 'PATCH',
    body: JSON.stringify({ completed }),
  });
}

export function getGroupTodoProgress(token: string, todoId: number): Promise<GroupTodoProgress> {
  return api<GroupTodoProgress>(`/groups/todos/${todoId}/progress`, token);
}

export function nudgeGroupTodo(token: string, todoId: number, type: 'read' | 'complete'): Promise<GroupTodoProgress> {
  return api<GroupTodoProgress>(`/groups/todos/${todoId}/nudge`, token, {
    method: 'POST',
    body: JSON.stringify({ type }),
  });
}

export function sendGroupTodoFeedback(token: string, todoId: number, userId: number, feedback: string): Promise<GroupTodoMemberState> {
  return api<GroupTodoMemberState>(`/groups/todos/${todoId}/members/${userId}/feedback`, token, {
    method: 'POST',
    body: JSON.stringify({ feedback }),
  });
}

export function returnGroupTodo(token: string, todoId: number, userId: number, reason: string): Promise<GroupTodoMemberState> {
  return api<GroupTodoMemberState>(`/groups/todos/${todoId}/members/${userId}/return`, token, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function listGroupNotifications(token: string, unreadOnly = false): Promise<GroupNotification[]> {
  return collectPages<GroupNotification>(async offset => {
    const extra = unreadOnly ? '&unread_only=true' : '';
    const { data, page } = await apiPage<GroupNotification[]>(
      pagePath('/groups/notifications', offset, DEFAULT_PAGE_LIMIT, extra ? extra.slice(1) : undefined),
      token,
      {},
      { offset, limit: DEFAULT_PAGE_LIMIT },
    );
    return { items: data, hasMore: page.hasMore, offset };
  }).then(result => result.items);
}

export function loadGroupNotificationsForViews(token: string): Promise<GroupNotification[]> {
  return optionalGroupLoad(listGroupNotifications(token), []);
}

export function markGroupNotificationRead(token: string, notificationId: number): Promise<{ ok: boolean }> {
  return api(`/groups/notifications/${notificationId}/read`, token, { method: 'POST' });
}

export function markAllGroupNotificationsRead(token: string): Promise<{ ok: boolean }> {
  return api('/groups/notifications/read-all', token, { method: 'POST' });
}

export function setGroupPushPreference(token: string, groupId: number, enabled: boolean): Promise<GroupSummary> {
  return api<GroupSummary>(`/groups/${groupId}/push-preference`, token, {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  });
}

export function registerGroupPushDevice(token: string, deviceToken: string, platform: GroupPushPlatform): Promise<{ ok: boolean }> {
  return api('/groups/push-devices/register', token, {
    method: 'POST',
    body: JSON.stringify({ device_token: deviceToken, platform }),
  });
}

export function unregisterGroupPushDevice(token: string, deviceToken: string, platform: GroupPushPlatform): Promise<{ ok: boolean }> {
  return api('/groups/push-devices/unregister', token, {
    method: 'POST',
    body: JSON.stringify({ device_token: deviceToken, platform }),
    timeoutMs: 3_000,
  });
}

export async function chooseAndUploadGroupAvatar(token: string) {
  const picked = await pickAttachmentImages(1);
  if (!picked.length) return null;
  return uploadAttachment(token, picked[0]);
}
