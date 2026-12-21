import type { EventItem } from '../../shared/models/api';
import { dateKey, getOccurrences } from './schedule';

/** 6 周 × 7 天：固定 42 格，保证月视图高度稳定。 */
export const CALENDAR_DAY_CELLS = 42;

export function buildMonthDays(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: CALENDAR_DAY_CELLS }, (_, index) =>
    new Date(month.getFullYear(), month.getMonth(), 1 - offset + index));
}

/** 一次性算出整月哪些日期有日程，避免 42 个格子各自遍历事件（O(42×N)）。 */
export function daysWithEvents(events: EventItem[], days: readonly Date[]): Set<string> {
  const set = new Set<string>();
  for (const day of days) {
    if (getOccurrences(events, day).length > 0) set.add(dateKey(day));
  }
  return set;
}
