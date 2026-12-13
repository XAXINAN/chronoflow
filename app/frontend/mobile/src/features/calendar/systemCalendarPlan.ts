import type { EventItem } from '../../shared/models/api';
import { nextOccurrence } from './schedule';

/** 同步写入的系统日历名称；与用户已有日历同名时优先复用。 */
export const SYSTEM_CALENDAR_TITLE = '时纪流';
/** 只同步最近 30 天到未来 180 天，避免无限重复日程产生大量系统事件。 */
export const SYSTEM_CALENDAR_PAST_DAYS = 30;
export const SYSTEM_CALENDAR_FUTURE_DAYS = 180;
/**
 * App 日程只有一个时间点。系统日历要求结束时间，这里让结束时间等于开始时间，
 * 避免在系统日历里显示成一段占用 30 分钟的日程。
 */
export const SYSTEM_CALENDAR_DURATION_MS = 0;
/** 单次同步的总量上限；超出时放弃较远的日程并提示用户。 */
export const SYSTEM_CALENDAR_MAX_OCCURRENCES = 800;
/** 单个日程在窗口内的上限，避免高频重复日程占满全部额度。 */
export const SYSTEM_CALENDAR_MAX_PER_EVENT = 240;

export type SystemCalendarOccurrence = {
  /** 事件内稳定标识：同一条日程的同一个发生时间。 */
  key: string;
  eventId: number;
  title: string;
  location: string | null;
  notes: string | null;
  start: Date;
  end: Date;
  /** 标题/时间/地点/备注的摘要，用于判断系统事件是否需要更新。 */
  fingerprint: string;
};

export type SystemCalendarPlan = {
  windowStart: Date;
  windowEnd: Date;
  occurrences: SystemCalendarOccurrence[];
  truncated: boolean;
};

export type StoredSystemEvent = { systemId: string; fingerprint: string };
export type SystemCalendarEntries = Record<string, StoredSystemEvent>;

export type SystemCalendarState = {
  calendarId: string;
  accountId: number;
  entries: SystemCalendarEntries;
};

export type SystemCalendarAction =
  | { type: 'create'; occurrence: SystemCalendarOccurrence }
  | { type: 'update'; occurrence: SystemCalendarOccurrence; systemId: string }
  | { type: 'delete'; key: string; systemId: string };

const pad = (value: number) => String(value).padStart(2, '0');

function dayBoundary(now: Date, offsetDays: number, endOfDay: boolean): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  if (endOfDay) date.setHours(23, 59, 59, 999);
  return date;
}

/** 地点写入系统日历 location 字段，名称和详细地址合并为一行。 */
export function systemCalendarLocation(event: EventItem): string | null {
  const parts = [event.place_name, event.address]
    .map(value => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

function fingerprintOf(
  event: EventItem,
  start: Date,
  end: Date,
  location: string | null,
  notes: string | null,
): string {
  return [event.title, String(start.getTime()), String(end.getTime()), location ?? '', notes ?? '']
    .join('\u0001');
}

function occurrenceOf(event: EventItem, start: Date): SystemCalendarOccurrence {
  const end = new Date(start.getTime() + SYSTEM_CALENDAR_DURATION_MS);
  const location = systemCalendarLocation(event);
  const notes = event.notes?.trim() || null;
  return {
    key: `${event.id}:${start.getTime()}`,
    eventId: event.id,
    title: event.title,
    location,
    notes,
    start,
    end,
    fingerprint: fingerprintOf(event, start, end, location, notes),
  };
}

/**
 * 生成需要写入系统日历的发生列表。
 *
 * 重复规则和跳过日期由 `nextOccurrence` 统一展开：系统日历里不需要再存一份
 * RRULE，因此用户“跳过一次”或修改重复规则后，下一次同步会得到一致的结果。
 */
export function planSystemCalendarOccurrences(
  events: EventItem[],
  now: Date = new Date(),
): SystemCalendarPlan {
  const windowStart = dayBoundary(now, -SYSTEM_CALENDAR_PAST_DAYS, false);
  const windowEnd = dayBoundary(now, SYSTEM_CALENDAR_FUTURE_DAYS, true);
  const occurrences: SystemCalendarOccurrence[] = [];
  let truncated = false;

  for (const event of events) {
    // 组织日程由组织页单独管理，不写入个人系统日历。
    if (event.organization_name) continue;
    let after = new Date(windowStart.getTime() - 1);
    let count = 0;
    while (count < SYSTEM_CALENDAR_MAX_PER_EVENT) {
      const start = nextOccurrence(event, after);
      if (!start || start.getTime() > windowEnd.getTime()) break;
      occurrences.push(occurrenceOf(event, start));
      count += 1;
      after = new Date(start.getTime() + 1);
    }
    if (count >= SYSTEM_CALENDAR_MAX_PER_EVENT) {
      const next = nextOccurrence(event, after);
      if (next && next.getTime() <= windowEnd.getTime()) truncated = true;
    }
  }

  occurrences.sort((left, right) => left.start.getTime() - right.start.getTime());
  if (occurrences.length > SYSTEM_CALENDAR_MAX_OCCURRENCES) {
    occurrences.length = SYSTEM_CALENDAR_MAX_OCCURRENCES;
    truncated = true;
  }
  return { windowStart, windowEnd, occurrences, truncated };
}

/**
 * 对比“期望的发生”和“上次同步的记录”，得出新增、更新和删除。
 * 纯函数便于测试；实际系统事件操作在 systemCalendarSync 中串行执行。
 */
export function planSystemCalendarSync(
  occurrences: SystemCalendarOccurrence[],
  entries: SystemCalendarEntries,
): SystemCalendarAction[] {
  const wanted = new Map(occurrences.map(occurrence => [occurrence.key, occurrence]));
  const actions: SystemCalendarAction[] = [];

  for (const [key, stored] of Object.entries(entries)) {
    const occurrence = wanted.get(key);
    if (!occurrence) {
      actions.push({ type: 'delete', key, systemId: stored.systemId });
      continue;
    }
    if (stored.fingerprint !== occurrence.fingerprint) {
      actions.push({ type: 'update', occurrence, systemId: stored.systemId });
    }
    wanted.delete(key);
  }
  for (const occurrence of wanted.values()) actions.push({ type: 'create', occurrence });
  return actions;
}

/** 解析 AsyncStorage 中的同步状态；损坏时返回 null，由调用方重新建立。 */
export function parseSystemCalendarState(raw: string | null): SystemCalendarState | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.calendarId !== 'string' || !candidate.calendarId) return null;
  if (!Number.isSafeInteger(candidate.accountId)) return null;
  const rawEntries = candidate.entries;
  if (typeof rawEntries !== 'object' || rawEntries === null || Array.isArray(rawEntries)) return null;
  const entries: SystemCalendarEntries = {};
  for (const [key, entry] of Object.entries(rawEntries as Record<string, unknown>)) {
    if (typeof entry !== 'object' || entry === null) return null;
    const item = entry as Record<string, unknown>;
    if (typeof item.systemId !== 'string' || !item.systemId) return null;
    if (typeof item.fingerprint !== 'string') return null;
    entries[key] = { systemId: item.systemId, fingerprint: item.fingerprint };
  }
  return { calendarId: candidate.calendarId, accountId: candidate.accountId as number, entries };
}

/** 用于提示的窗口描述，例如“最近 30 天至未来 180 天”。 */
export const SYSTEM_CALENDAR_WINDOW_LABEL = `最近 ${SYSTEM_CALENDAR_PAST_DAYS} 天至未来 ${SYSTEM_CALENDAR_FUTURE_DAYS} 天`;

/** 供调试/日志使用：把窗口边界格式化为本地日期。 */
export function systemCalendarWindowLabel(plan: SystemCalendarPlan): string {
  const start = plan.windowStart;
  const end = plan.windowEnd;
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`
    + ` ~ ${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
}
