import type { EventItem, Recurrence, TodoItem } from '../../shared/models/api';
import { eventAnchor, eventAnchorTime, nextOccurrence } from './schedule';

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
/** 只有单边时间时系统日历不占用额外时段；双边时间使用真实时长。 */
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
  const anchor = eventAnchor(event);
  const startMillis = anchor?.getTime() ?? NaN;
  if (!Number.isFinite(startMillis)) {
    throw new Error(`日程时间格式不正确：${event.title}`);
  }
  const parsedEnd = event.end_at ? Date.parse(event.end_at) : NaN;
  const endMillis = event.start_at && Number.isFinite(parsedEnd) && parsedEnd >= startMillis
    ? parsedEnd : startMillis + SYSTEM_CALENDAR_DURATION_MS;
  return {
    eventId: event.id,
    title: event.title,
    startMillis,
    endMillis,
    allDay: false,
    timezone: SYSTEM_CALENDAR_TIMEZONE,
    rrule: recurrenceToRrule(event.recurrence),
    description: event.notes ?? '',
    locationName: event.place_name ?? '',
    locationDetail: '',
    locationAddress: event.address ?? '',
  };
}

/** Expand the app's recurrence rules and skipped dates into concrete events. */
export function systemCalendarEventOccurrences(
  event: EventItem,
  rangeStart: Date,
  rangeEnd: Date,
): SystemCalendarEvent[] {
  const base = buildSystemCalendarEvent(event);
  const result: SystemCalendarEvent[] = [];
  let cursor = new Date(rangeStart.getTime() - 1);
  while (true) {
    const occurrence = nextOccurrence(event, cursor);
    if (!occurrence || occurrence.getTime() > rangeEnd.getTime()) return result;
    if (result.length >= 500) throw new Error('重复日程在同步范围内的次数过多');
    const startMillis = occurrence.getTime();
    result.push({ ...base, startMillis, endMillis: startMillis + (base.endMillis - base.startMillis), rrule: '' });
    cursor = new Date(startMillis + 1);
  }
}

/** Preserve explicitly selected one-off events outside the normal rolling window. */
export function selectedSystemCalendarEventOccurrences(event: EventItem, rangeStart: Date, rangeEnd: Date): SystemCalendarEvent[] {
  if (!event.recurrence) return [buildSystemCalendarEvent(event)];
  const current = systemCalendarEventOccurrences(event, rangeStart, rangeEnd);
  if (current.length) return current;
  const start = eventAnchor(event);
  if (!start) throw new Error(`日程时间格式不正确：${event.title}`);
  return systemCalendarEventOccurrences(event, new Date(start.getTime() - 1), new Date(start.getTime() + SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD * DAY_MS));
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

/** Explicitly imported completed todos remain visible with their completion state. */
export function buildSelectedSystemCalendarTask(todo: TodoItem, now: Date = new Date()): SystemCalendarEvent | null {
  const task = buildSystemCalendarTask(todo.completed ? { ...todo, completed: false } : todo, now);
  return task && todo.completed ? { ...task, description: `${task.description} · 已完成` } : task;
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
 */
export function isSystemCalendarEventInBackfillRange(
  event: EventItem,
  rangeStart: Date,
  rangeEnd: Date,
): boolean {
  const first = eventAnchorTime(event);
  if (!Number.isFinite(first)) return false;
  const startMs = rangeStart.getTime();
  const endMs = rangeEnd.getTime();
  if (!event.recurrence) {
    return first >= startMs && first <= endMs;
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
