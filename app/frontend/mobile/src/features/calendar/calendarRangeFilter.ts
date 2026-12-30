import type { EventItem, TodoItem } from '../../shared/models/api';
import { eventAnchorTime, nextOccurrence } from './schedule';

/** Return the first occurrence in the inclusive local-date range, or null. */
export function eventTimeInRange(event: EventItem, start: Date | null, end: Date | null): number | null {
  const first = eventAnchorTime(event);
  if (!Number.isFinite(first)) return null;
  if (!start && !end) return first;
  const lower = start ? new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() : first;
  const upper = end ? new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1).getTime() : Infinity;
  const occurrence = nextOccurrence(event, new Date(lower));
  return occurrence && occurrence.getTime() < upper ? occurrence.getTime() : null;
}

export function todoTimeInRange(todo: TodoItem, start: Date | null, end: Date | null): number | null {
  const time = todo.due_at ? Date.parse(todo.due_at) : NaN;
  if (!start && !end) return Number.isFinite(time) ? time : Infinity;
  if (!Number.isFinite(time)) return null;
  const lower = start ? new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() : -Infinity;
  const upper = end ? new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1).getTime() : Infinity;
  return time >= lower && time < upper ? time : null;
}
