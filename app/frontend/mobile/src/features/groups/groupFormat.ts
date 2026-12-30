import { eventTimeLabel } from '../../shared/domain/schedule';
import type { EventItem, GroupEventItem, GroupJoinMode, GroupNotification, GroupRole, GroupSummary } from '../../shared/models/api';
import { formatTodoDue } from '../todos/todo';

export function groupRoleLabel(role: GroupRole | null | undefined) {
  if (role === 'owner') return '群主';
  if (role === 'admin') return '管理员';
  if (role === 'member') return '成员';
  return '非成员';
}

export function groupJoinModeLabel(mode: GroupJoinMode | null | undefined) {
  return mode === 'approval' ? '管理员审核' : '直接加入';
}

export function groupPermissionSummary(group: Pick<GroupSummary, 'role' | 'member_count' | 'admin_count'>) {
  return `${group.member_count} 位成员 · ${group.admin_count} 位管理员`;
}

export function groupMemberNumberLabel(nickname: string | null | undefined, chronoflowNumber: string | null | undefined) {
  const number = chronoflowNumber?.trim();
  if (!number) return '时纪号：—';
  const name = nickname?.trim() || '';
  if (name === `时纪号 ${number}` || name === `时纪号：${number}`) return '';
  return `时纪号：${number}`;
}

export function groupEventTime(item: Pick<EventItem, 'start_at' | 'end_at'>) {
  return eventTimeLabel(item);
}

export function groupTodoDueLabel(value: string | null) {
  if (!value) return '未设置截止时间';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? formatTodoDue(date) : '时间无效';
}

export function shortDateTime(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

export function groupMemberAudienceLabel(mode: 'all' | 'selected' | null | undefined, memberIds?: readonly number[] | null) {
  if (mode === 'all') return '全部成员';
  if (mode === 'selected') return `指定成员${memberIds?.length ? ` · ${memberIds.length} 人` : ''}`;
  return '';
}

export function inviteCodeFromPayload(payload: string) {
  const match = /[?&]code=([^&#]+)/i.exec(payload);
  if (!match) return payload.trim();
  try {
    return decodeURIComponent(match[1]).trim();
  } catch {
    return match[1].trim();
  }
}

export type GroupNotificationTodoTarget = { groupId: number; kind: 'todo'; todoId: number };
export type GroupNotificationEventTarget = { groupId: number; kind: 'event'; eventId: number; occurrenceDate: string };
export type GroupNotificationTarget = GroupNotificationTodoTarget | GroupNotificationEventTarget;
export type GroupEventReference = { eventId: number; occurrenceDate: string | null };

const GROUP_EVENT_REFERENCE_PATTERN = /^([1-9]\d{0,14})(?::(\d{4}-\d{2}-\d{2}))?$/;

export function parseGroupEventReference(value: string | null | undefined): GroupEventReference | null {
  if (!value) return null;
  const match = GROUP_EVENT_REFERENCE_PATTERN.exec(value.trim());
  if (!match) return null;
  const eventId = Number(match[1]);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) return null;
  const occurrenceDate = match[2] ?? null;
  if (occurrenceDate && !validDateKey(occurrenceDate)) return null;
  return { eventId, occurrenceDate };
}

function validDateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

export function groupNotificationTodoTarget(
  item: Pick<GroupNotification, 'group_id' | 'reference_type' | 'reference_id'>,
): GroupNotificationTodoTarget | null {
  if (item.group_id == null || item.reference_type !== 'todo') return null;
  const todoId = Number(item.reference_id);
  if (!Number.isInteger(todoId) || todoId <= 0) return null;
  return { groupId: item.group_id, kind: 'todo', todoId };
}

export function groupNotificationTarget(
  item: Pick<GroupNotification, 'group_id' | 'reference_type' | 'reference_id'>,
  groupEvents?: readonly GroupEventItem[],
): GroupNotificationTarget | null {
  if (item.group_id == null) return null;
  if (item.reference_type === 'todo') return groupNotificationTodoTarget(item);
  if (item.reference_type !== 'event') return null;
  const reference = parseGroupEventReference(item.reference_id);
  if (!reference) return null;
  const occurrenceDate = reference.occurrenceDate
    ?? groupEvents?.find(event => event.id === reference.eventId)?.occurrence_date
    ?? null;
  if (!occurrenceDate) return null;
  return { groupId: item.group_id, kind: 'event', eventId: reference.eventId, occurrenceDate };
}
