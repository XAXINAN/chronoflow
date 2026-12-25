import { addDays, dateKey } from './schedule';

export type WidgetTimed = { at: string };

/** 每类（日程/待办）最多显示的条数（TR-MOBILE-03）；超出由底栏「还有 N 项」提示。 */
export const WIDGET_ROW_LIMIT = 3;

/** 桌面组件的展示规则（TS/Android/iOS 共用同一语义，原生侧见 ChronoWidget.java）。 */
export function formatWidgetTime(at: string): string {
  const date = new Date(at);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatWidgetDay(at: string, now: Date = new Date()): string {
  const date = new Date(at);
  if (dateKey(date) === dateKey(now)) return '今天';
  if (dateKey(date) === dateKey(addDays(now, 1))) return '明天';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

/** 左侧时间列：今天只放时间，明天放“明天”，更远放“12/13”。 */
export function formatWidgetShortDay(at: string, now: Date = new Date()): string {
  const date = new Date(at);
  if (dateKey(date) === dateKey(now)) return formatWidgetTime(at);
  if (dateKey(date) === dateKey(addDays(now, 1))) return '明天';
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function formatWidgetDue(dueAt: string | null | undefined, now: Date = new Date()): string | null {
  if (!dueAt) return null;
  const date = new Date(dueAt);
  if (!Number.isFinite(date.getTime())) return null;
  return `${formatWidgetDay(dueAt, now)} ${formatWidgetTime(dueAt)}`;
}

/**
 * 组件日程顺序：未开始的按时间升序在前，今天已过时间的按时间降序排后。
 * 与 Android ChronoWidget.java 的 orderedEvents 保持一致。
 */
export function orderWidgetEvents<T extends WidgetTimed>(events: readonly T[], now: Date = new Date()): T[] {
  const cutoff = now.getTime();
  const today = dateKey(now);
  const future = events
    .filter(item => new Date(item.at).getTime() >= cutoff)
    .sort((left, right) => new Date(left.at).getTime() - new Date(right.at).getTime());
  const past = events
    .filter(item => {
      const time = new Date(item.at).getTime();
      return time < cutoff && dateKey(new Date(item.at)) === today;
    })
    .sort((left, right) => new Date(right.at).getTime() - new Date(left.at).getTime());
  return [...future, ...past];
}
