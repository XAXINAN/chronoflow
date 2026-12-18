import type { EventItem, Recurrence, TodoItem } from '../../shared/models/api';
import { nextOccurrence } from './schedule';

/**
 * 系统日历单向导出的纯数据转换（旧版原生 CalendarContract 模式）。
 *
 * 这里刻意不碰 React Native / 原生模块：导出内容长什么样、重复日程用 DTEND 还是
 * DURATION 这类规则可以单测；真正的 ContentResolver 写在
 * `native/calendar/CalendarSyncModule.java`。
 */

/** 写进系统日历时附加的来源说明，用户一眼能看出这条是谁写的。 */
export const SYSTEM_CALENDAR_SOURCE_NOTE = '来自时纪流';
/** 没有截止时间的待办持续显示一年。 */
export const SYSTEM_CALENDAR_TASK_DEFAULT_END_MS = 365 * 24 * 60 * 60_000;
/** 首次开启同步时的回填时间窗：往前 30 天、往后 365 天。 */
export const SYSTEM_CALENDAR_BACKFILL_DAYS_BACK = 30;
export const SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD = 365;
export const SYSTEM_CALENDAR_TIMEZONE = 'Asia/Shanghai';
/** 单次同步写入上限，避免异常数据量把系统日历写入拖垮。 */
export const SYSTEM_CALENDAR_MAX_EVENTS = 300;
export const SYSTEM_CALENDAR_MAX_TODOS = 300;
/** App 日程只有一个时间点；系统日历里开始与结束时间相同，不占用时段。 */
export const SYSTEM_CALENDAR_DURATION_MS = 0;
const DAY_MS = 24 * 60 * 60_000;

export interface SystemCalendarEvent {
  eventId: number;
  title: string;
  /** 绝对时刻（epoch 毫秒），系统日历按这个值落库 */
  startMillis: number;
  endMillis: number;
  /** 全天事件：待办只表达“哪一天要做完”，不占用具体时段 */
  allDay: boolean;
  timezone: string;
  /** RFC 5545 重复规则；空串表示不重复 */
  rrule: string;
  description: string;
  locationName: string;
  locationDetail: string;
  locationAddress: string;
}

/** 把目标应用的重复规则转成 RFC 5545 RRULE；不重复返回空串。 */
export function recurrenceToRrule(recurrence: Recurrence | null | undefined): string {
  if (!recurrence) return '';
  const frequency = {
    day: 'DAILY',
    week: 'WEEKLY',
    month: 'MONTHLY',
    year: 'YEARLY',
  } as const;
  const freq = frequency[recurrence.unit];
  if (!freq) return '';
  const parts = [`FREQ=${freq}`];
  const interval = Math.max(1, Math.floor(Number(recurrence.interval) || 1));
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (recurrence.end_type === 'date' && typeof recurrence.end_value === 'string') {
    const compact = recurrence.end_value.replace(/-/g, '').trim();
    if (/^\d{8}$/.test(compact)) parts.push(`UNTIL=${compact}`);
  } else if (recurrence.end_type === 'count') {
    const count = Math.max(1, Math.floor(Number(recurrence.end_value) || 1));
    parts.push(`COUNT=${count}`);
  }
  return parts.join(';');
}

/** 把日程转成原生模块要的字段；时间坏掉的条目直接抛错。 */
export function buildSystemCalendarEvent(event: EventItem): SystemCalendarEvent {
  const startMillis = Date.parse(event.start_at);
  if (!Number.isFinite(startMillis)) {
    throw new Error(`日程时间格式不正确：${event.title}`);
  }
  // 目标应用的日程只有一个时间点：开始与结束时间相同。
  return {
    eventId: event.id,
    title: event.title,
    startMillis,
    endMillis: startMillis + SYSTEM_CALENDAR_DURATION_MS,
    allDay: false,
    timezone: SYSTEM_CALENDAR_TIMEZONE,
    rrule: recurrenceToRrule(event.recurrence),
    description: event.notes ?? '',
    locationName: event.place_name ?? '',
    locationDetail: '',
    locationAddress: event.address ?? '',
  };
}

/**
 * 把待办转换成系统日历条目。
 *
 * 未完成的待办都会导出；已完成返回 null。
 * 有截止时间的待办按“截止日全天”导出；没有截止时间的待办从今天开始持续显示。
 */
export function buildSystemCalendarTask(
  todo: TodoItem,
  now: Date = new Date(),
): SystemCalendarEvent | null {
  if (todo.completed) {
    return null;
  }

  let startMillis: number;
  let endMillis: number;
  let sourceNote: string;
  if (todo.due_at) {
    const dueMillis = Date.parse(todo.due_at);
    if (!Number.isFinite(dueMillis)) {
      return null;
    }
    // 截止时间是具体时刻，但系统日历里用整天表示，具体时刻写进备注。
    const dueDate = appDateKey(new Date(dueMillis));
    startMillis = appDayStartUtcMillis(dueDate);
    endMillis = startMillis + DAY_MS;
    sourceNote = `${SYSTEM_CALENDAR_SOURCE_NOTE} · 待办（截止 ${formatAppDateTime(dueMillis)}）`;
  } else {
    startMillis = appDayStartUtcMillis(appDateKey(now));
    if (!Number.isFinite(startMillis)) {
      return null;
    }
    endMillis = startMillis + SYSTEM_CALENDAR_TASK_DEFAULT_END_MS;
    sourceNote = `${SYSTEM_CALENDAR_SOURCE_NOTE} · 待办（未设置截止时间，从今天起持续显示）`;
  }

  return {
    // 原生模块只认识 eventId；日程用正数，待办用负数，映射表里不会互相覆盖。
    eventId: -todo.id,
    title: todo.title,
    startMillis,
    endMillis,
    allDay: true,
    timezone: SYSTEM_CALENDAR_TIMEZONE,
    rrule: '',
    description: sourceNote,
    locationName: todo.place_name ?? '',
    locationDetail: '',
    locationAddress: '',
  };
}

/** 把 YYYY-MM-DD 转成该日 UTC 零点；系统日历的全天事件按 UTC 零点落库。 */
function appDayStartUtcMillis(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day);
}

/** 备注里保留待办的具体截止时刻，例如 2026-11-18 18:00。 */
function formatAppDateTime(millis: number): string {
  const date = new Date(millis);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: SYSTEM_CALENDAR_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${appDateKey(date)} ${time}`;
}

function appDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SYSTEM_CALENDAR_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** 首次开启同步时回填的时间窗：往前 30 天零点到往后 365 天结束。 */
export function systemCalendarBackfillWindow(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - SYSTEM_CALENDAR_BACKFILL_DAYS_BACK);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD);
  return { start, end };
}

/**
 * 首次开启同步时，只回填时间窗内出现过（含重复日程的某一次出现）的个人日程；
 * 组织日程不写入个人系统日历。
 */
export function isSystemCalendarEventInBackfillRange(
  event: EventItem,
  rangeStart: Date,
  rangeEnd: Date,
): boolean {
  if (event.organization_name) return false;
  const first = new Date(event.start_at);
  if (!Number.isFinite(first.getTime())) return false;
  const startMs = rangeStart.getTime();
  const endMs = rangeEnd.getTime();
  if (!event.recurrence) {
    return first.getTime() >= startMs && first.getTime() <= endMs;
  }
  const next = nextOccurrence(event, new Date(startMs - 1));
  return next !== null && next.getTime() <= endMs;
}

/**
 * 首次开启同步时，有截止时间的待办只补时间窗内的；没有截止时间的待办全部补上；
 * 已完成的待办不补，并会顺手删除旧条目。
 */
export function isSystemCalendarTaskInBackfillRange(
  todo: TodoItem,
  rangeStart: Date,
  rangeEnd: Date,
): boolean {
  if (todo.completed) return false;
  if (!todo.due_at) return true;
  const due = Date.parse(todo.due_at);
  return Number.isFinite(due) && due >= rangeStart.getTime() && due <= rangeEnd.getTime();
}


/** 判断一份待写入数据的内容指纹，用于增量同步时跳过未变化的条目。 */
export function systemCalendarFingerprint(payload: SystemCalendarEvent): string {
  const serialized = JSON.stringify([
    payload.eventId,
    payload.title,
    payload.startMillis,
    payload.endMillis,
    payload.allDay ? 1 : 0,
    payload.timezone,
    payload.rrule,
    payload.description,
    payload.locationName,
    payload.locationDetail,
    payload.locationAddress,
  ]);
  // FNV-1a 32 位：足够区分条目变更，存进 AsyncStorage 体积也很小。
  let hash = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${serialized.length.toString(16)}-${hash.toString(16).padStart(8, '0')}`;
}

export interface SystemCalendarSyncPlan {
  /** 需要新增或更新的系统日历条目。 */
  upserts: SystemCalendarEvent[];
  /** 曾经导出、但当前不应再存在的条目 id（日程为正数，待办为负数）。 */
  deletes: number[];
  /** 当前期望保留的所有条目 id -> 内容指纹，调用方只在写入成功后落盘。 */
  fingerprints: Record<string, string>;
  /** 数据本身异常导致无法转换的条目数。 */
  invalid: number;
}

/**
 * 计算一次增量同步：保留时间窗内未完成的个人日程/待办，删除已删除、已完成或
 * 移出时间窗的旧条目，并跳过指纹未变化的条目。
 */
export function planSystemCalendarSync(
  events: ReadonlyArray<EventItem>,
  todos: ReadonlyArray<TodoItem>,
  mappedEventIds: ReadonlySet<number> | ReadonlyArray<number>,
  previousFingerprints: Readonly<Record<string, string>> = {},
  now: Date = new Date(),
): SystemCalendarSyncPlan {
  const window = systemCalendarBackfillWindow(now);
  const mapped = mappedEventIds instanceof Set ? mappedEventIds : new Set(mappedEventIds);
  const desired = new Map<number, { payload: SystemCalendarEvent; fingerprint: string }>();
  let invalid = 0;

  let eventCount = 0;
  for (const event of events) {
    if (eventCount >= SYSTEM_CALENDAR_MAX_EVENTS) break;
    if (!isSystemCalendarEventInBackfillRange(event, window.start, window.end)) continue;
    try {
      const payload = buildSystemCalendarEvent(event);
      desired.set(payload.eventId, { payload, fingerprint: systemCalendarFingerprint(payload) });
      eventCount += 1;
    } catch {
      invalid += 1;
    }
  }

  let todoCount = 0;
  for (const todo of todos) {
    if (todoCount >= SYSTEM_CALENDAR_MAX_TODOS) break;
    if (!isSystemCalendarTaskInBackfillRange(todo, window.start, window.end)) continue;
    const payload = buildSystemCalendarTask(todo, now);
    if (!payload) continue;
    desired.set(payload.eventId, { payload, fingerprint: systemCalendarFingerprint(payload) });
    todoCount += 1;
  }

  const upserts: SystemCalendarEvent[] = [];
  const fingerprints: Record<string, string> = {};
  for (const [eventId, entry] of desired) {
    const key = String(eventId);
    fingerprints[key] = entry.fingerprint;
    if (!mapped.has(eventId) || previousFingerprints[key] !== entry.fingerprint) {
      upserts.push(entry.payload);
    }
  }
  const deletes = [...mapped].filter(eventId => !desired.has(eventId));
  return { upserts, deletes, fingerprints, invalid };
}
