import type { EventItem, Recurrence } from '../../shared/models/api';

const pad = (value: number) => String(value).padStart(2, '0');
export function positiveIntegerInput(value: string, maximum: number): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= maximum ? parsed : null;
}
export const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const localInput = (date = new Date()) => `${dateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** 日程的时间锚点：优先开始时间；兼容旧数据时回退到结束时间。 */
export function eventAnchorValue(event: Pick<EventItem, 'start_at' | 'end_at'>): string | null {
  return event.start_at ?? event.end_at ?? null;
}

export function eventAnchor(event: Pick<EventItem, 'start_at' | 'end_at'>): Date | null {
  const value = eventAnchorValue(event);
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function eventAnchorTime(event: Pick<EventItem, 'start_at' | 'end_at'>): number {
  return eventAnchor(event)?.getTime() ?? NaN;
}

export type EventTimeRangeError = 'missing' | 'invalidStart' | 'invalidEnd' | 'reversed';

function localDateTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day && date.getHours() === hour && date.getMinutes() === minute ? date : null;
}

/** 日程时间允许只填开始、只填截止或两者都填；两者都填时截止不得早于开始。 */
export function eventTimeRangeError(startAt: string, endAt: string): EventTimeRangeError | null {
  if (!startAt && !endAt) return 'missing';
  const start = startAt ? localDateTime(startAt) : null;
  const end = endAt ? localDateTime(endAt) : null;
  if (startAt && !start) return 'invalidStart';
  if (endAt && !end) return 'invalidEnd';
  if (start && end && end.getTime() < start.getTime()) return 'reversed';
  return null;
}

function clockLabel(date: Date): string {
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function dateClockLabel(date: Date): string {
  return `${date.getMonth() + 1}月${date.getDate()}日 ${clockLabel(date)}`;
}

/** 日程卡片统一的时间文案：仅开始、仅结束、同日开始结束或跨日时间范围。 */
export function eventTimeLabel(event: Pick<EventItem, 'start_at' | 'end_at'>): string {
  const start = event.start_at ? new Date(event.start_at) : null;
  const end = event.end_at ? new Date(event.end_at) : null;
  const validStart = start && Number.isFinite(start.getTime()) ? start : null;
  const validEnd = end && Number.isFinite(end.getTime()) ? end : null;
  if (validStart && validEnd) {
    if (dateKey(validStart) === dateKey(validEnd)) {
      return `${clockLabel(validStart)}–${clockLabel(validEnd)}`;
    }
    return `${dateClockLabel(validStart)}–${dateClockLabel(validEnd)}`;
  }
  if (validStart) return `开始于 ${clockLabel(validStart)}`;
  if (validEnd) return `结束于 ${clockLabel(validEnd)}`;
  return '时间待定';
}

// Always calculate from the first occurrence, so a short month does not shift later dates.
export function occurrenceAt(first: Date, recurrence: Recurrence, index: number): Date {
  const next = new Date(first);
  const step = recurrence.interval * index;
  if (recurrence.unit === 'day' || recurrence.unit === 'week') {
    next.setDate(next.getDate() + step * (recurrence.unit === 'week' ? 7 : 1));
  } else {
    const day = next.getDate();
    next.setDate(1);
    if (recurrence.unit === 'month') next.setMonth(next.getMonth() + step);
    else next.setFullYear(next.getFullYear() + step);
    next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  }
  return next;
}

export function addPeriod(date: Date, recurrence: Recurrence) { return occurrenceAt(date, recurrence, 1); }

export function validRecurrence(recurrence: Recurrence): boolean {
  return Number.isInteger(recurrence.interval) && recurrence.interval > 0 && recurrence.interval <= 10000 && ['day', 'week', 'month', 'year'].includes(recurrence.unit);
}

// Locate the first occurrence on or after a timestamp with logarithmic search.
export function nextOccurrence(event: EventItem, after: Date): Date | null {
  const first = eventAnchor(event);
  if (!first || !Number.isFinite(after.getTime())) return null;
  const rule = event.recurrence;
  if (!rule) return first >= after && !event.skipped_dates?.includes(dateKey(first)) ? first : null;
  if (!validRecurrence(rule)) return null;
  const count = Number(rule.end_value);
  const maximum = rule.end_type === 'count' ? (Number.isInteger(count) && count > 0 ? Math.min(10000, count) : 0) : Infinity;
  let low = 0, high = Math.min(1, maximum);
  // Date-ended rules are not limited to 10,000 occurrences. Grow the search
  // range until it brackets the target (or reaches the Date implementation's
  // range), then search that range logarithmically.
  while (high < maximum) {
    const candidate = occurrenceAt(first, rule, high).getTime();
    if (!Number.isFinite(candidate) || candidate >= after.getTime()) break;
    low = high + 1;
    high = Math.min(maximum, high * 2);
  }
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = occurrenceAt(first, rule, middle).getTime();
    if (Number.isFinite(candidate) && candidate < after.getTime()) low = middle + 1;
    else high = middle;
  }
  for (let index = low; index < maximum; index++) {
    const occurrence = occurrenceAt(first, rule, index);
    if (!Number.isFinite(occurrence.getTime())) return null;
    const key = dateKey(occurrence);
    if (rule.end_type === 'date' && (typeof rule.end_value !== 'string' || key > rule.end_value)) return null;
    if (!event.skipped_dates?.includes(key)) return occurrence;
  }
  return null;
}

export function isOccurrence(event: EventItem, day: Date) {
  const start = new Date(day); start.setHours(0, 0, 0, 0);
  const occurrence = nextOccurrence(event, start);
  return occurrence !== null && dateKey(occurrence) === dateKey(day);
}

export function getOccurrences(events: EventItem[], day: Date) {
  return events.filter(event => isOccurrence(event, day)).sort((left, right) => {
    const a = eventAnchor(left), b = eventAnchor(right);
    if (!a || !b) return 0;
    return (a.getHours() * 60 + a.getMinutes()) - (b.getHours() * 60 + b.getMinutes());
  });
}

/**
 * 把时刻按指定时区偏移（分钟，东八区为 +480）格式化为带偏移的 ISO 字符串，
 * 例如 `2026-01-01T00:30:00+08:00`。
 *
 * 为什么不用 `toISOString()`：它会转成 UTC，跨时区边界时服务端按 UTC 取本地日期，
 * 会与用户在设备上看到的日期不一致（例如本地 00:30 被当成前一天）。
 */
export function formatOffsetDateTime(date: Date, offsetMinutes: number): string {
  const offset = Number.isFinite(offsetMinutes) ? Math.trunc(offsetMinutes) : 0;
  const shifted = new Date(date.getTime() + offset * 60_000);
  const sign = offset < 0 ? '-' : '+';
  const absolute = Math.abs(offset);
  const suffix = `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
    + `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}${suffix}`;
}

/** 用设备当前时区偏移格式化（提交给服务端的时间都走这里）。 */
export const toLocalOffsetString = (date: Date = new Date()) => formatOffsetDateTime(date, -date.getTimezoneOffset());

export const addDays = (date: Date, days: number) => {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes());
  result.setDate(result.getDate() + days);
  return result;
};

export const dateFromKey = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null;
};

/** 与设备语言无关的中文日期显示。 */
export const formatChineseDate = (date: Date) => `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
