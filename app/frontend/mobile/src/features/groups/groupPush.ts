import { parseGroupEventReference } from './groupFormat';

export const GROUP_PUSH_CHANNEL_ID = 'chronoflow-groups-private';
export const GROUP_PUSH_PROJECT_ID = 'f72c5b79-c73a-428f-9580-8b83683a7993';

export type GroupPushPlatform = 'android' | 'ios';

export type GroupPushNotificationData = {
  groupId: number | null;
  notificationId: number | null;
  kind: string | null;
  referenceType: string | null;
  referenceId: string | null;
};

export type GroupPushDestination =
  | { screen: 'group'; groupId: number; todoId: number | null; eventId?: number; occurrenceDate?: string | null }
  | { screen: 'notifications' };

function normalizedString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  return text.slice(0, maxLength);
}

function normalizedValueText(value: unknown, maxLength: number): string | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value).slice(0, maxLength) : null;
  }
  return normalizedString(value, maxLength);
}

function positiveInteger(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== 'string' || !/^[1-9]\d{0,14}$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function groupPushPlatform(value: unknown): GroupPushPlatform | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return normalized === 'android' || normalized === 'ios' ? normalized : null;
}

/** 只接受本应用群组推送；其他来源的通知不参与群组跳转。 */
export function parseGroupPushData(value: unknown): GroupPushNotificationData | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (record.source !== 'group') return null;
  return {
    groupId: positiveInteger(record.groupId),
    notificationId: positiveInteger(record.notificationId),
    kind: normalizedString(record.kind, 64),
    referenceType: normalizedString(record.referenceType, 32)?.toLowerCase() ?? null,
    referenceId: normalizedValueText(record.referenceId, 128),
  };
}

export function groupPushNotificationData(response: unknown): GroupPushNotificationData | null {
  if (!response || typeof response !== 'object') return null;
  const notification = (response as { notification?: unknown }).notification;
  if (!notification || typeof notification !== 'object') return null;
  const request = (notification as { request?: unknown }).request;
  if (!request || typeof request !== 'object') return null;
  const content = (request as { content?: unknown }).content;
  if (!content || typeof content !== 'object') return null;
  return parseGroupPushData((content as { data?: unknown }).data);
}

export function groupPushDestination(data: GroupPushNotificationData): GroupPushDestination {
  if (data.groupId == null || data.kind === 'group_dissolved') return { screen: 'notifications' };
  const todoId = data.referenceType === 'todo' ? positiveInteger(data.referenceId) : null;
  if (data.referenceType === 'event') {
    const reference = parseGroupEventReference(data.referenceId);
    if (reference) {
      return {
        screen: 'group',
        groupId: data.groupId,
        todoId: null,
        eventId: reference.eventId,
        occurrenceDate: reference.occurrenceDate,
      };
    }
  }
  return { screen: 'group', groupId: data.groupId, todoId };
}
