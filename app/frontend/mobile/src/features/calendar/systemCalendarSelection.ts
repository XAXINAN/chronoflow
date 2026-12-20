export type CalendarSelection = { events: number[]; todos: number[] };

export function emptyCalendarSelection(): CalendarSelection { return { events: [], todos: [] }; }

/** Only positive, safe integer IDs are accepted from persisted state or the UI. */
export function normalizeCalendarSelection(value: unknown): CalendarSelection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyCalendarSelection();
  const record = value as { events?: unknown; todos?: unknown };
  const ids = (input: unknown) => Array.isArray(input)
    ? [...new Set(input.filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0))]
    : [];
  return { events: ids(record.events), todos: ids(record.todos) };
}

export function mergeCalendarSelection(current: CalendarSelection, incoming: CalendarSelection): CalendarSelection {
  return normalizeCalendarSelection({ events: [...current.events, ...incoming.events], todos: [...current.todos, ...incoming.todos] });
}

export function isCalendarItemSelected(selection: CalendarSelection, kind: 'event' | 'todo', id: number): boolean {
  return (kind === 'event' ? selection.events : selection.todos).includes(id);
}

/** Convert existing app-owned calendar mappings into the corresponding selection. */
export function calendarSelectionFromMappingKeys(keys: unknown): CalendarSelection {
  if (!Array.isArray(keys)) throw new Error('系统日历映射无效');
  const events: number[] = [];
  const todos: number[] = [];
  for (const key of keys) {
    if (typeof key !== 'string' || !/^-?\d+(?:@\d+)?$/.test(key)) continue;
    const id = Number(key.split('@')[0]);
    if (!Number.isSafeInteger(id) || id === 0) continue;
    if (id > 0) events.push(id); else todos.push(-id);
  }
  return normalizeCalendarSelection({ events, todos });
}
