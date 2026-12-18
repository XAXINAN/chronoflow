import type { EventItem, TodoItem } from '../../shared/models/api';
import { addDays, dateKey, getOccurrences } from '../calendar/schedule';

/** 组件快照覆盖未来 7 天，跨午夜后仍能选出“今天”。 */
export const WIDGET_DAYS = 7;
export const WIDGET_MAX_EVENTS = 30;
export const WIDGET_MAX_TODOS = 8;
export const WIDGET_TITLE_MAX = 48;

export type WidgetEventItem = {
  id: number;
  title: string;
  /** 本次出现的本地时间（ISO 字符串）。 */
  at: string;
  placeName?: string | null;
};

export type WidgetTodoItem = {
  id: number;
  title: string;
  dueAt?: string | null;
};

/** iOS 组件里已乐观打勾、等待 App 打开时同步的待办。 */
export type WidgetPendingTodo = { id: number; accountId: number };

export type WidgetData = {
  version: 1;
  generatedAt: string;
  accountId: number | null;
  events: WidgetEventItem[];
  todos: WidgetTodoItem[];
  pendingSync: WidgetPendingTodo[];
  /** iOS 组件里当前选中的标签页；Android 使用本地 SharedPreferences 单独保存。 */
  activeTab?: 'events' | 'todos';
};

export type WidgetTimelineLike = {
  date: Date | string;
  props?: { pendingSync?: WidgetPendingTodo[] } | null;
};

export function emptyWidgetData(now: Date = new Date()): WidgetData {
  return {
    version: 1,
    generatedAt: now.toISOString(),
    accountId: null,
    events: [],
    todos: [],
    pendingSync: [],
    activeTab: 'events',
  };
}

function truncateTitle(title: string): string {
  const trimmed = title.trim();
  const points = Array.from(trimmed);
  return points.length <= WIDGET_TITLE_MAX ? trimmed : `${points.slice(0, WIDGET_TITLE_MAX).join('')}…`;
}

/** 重复日程只保留开始时刻，日期换成 occurrences 命中的那一天。 */
function occurrenceAt(event: EventItem, day: Date): string {
  const start = new Date(event.start_at);
  const at = new Date(day);
  at.setHours(start.getHours(), start.getMinutes(), 0, 0);
  return at.toISOString();
}

export function buildWidgetData(
  events: EventItem[],
  todos: TodoItem[],
  now: Date = new Date(),
  accountId: number | null = null,
  pendingSync: WidgetPendingTodo[] = [],
): WidgetData {
  const seen = new Set<string>();
  const widgetEvents: WidgetEventItem[] = [];
  for (let offset = 0; offset < WIDGET_DAYS; offset += 1) {
    const day = addDays(now, offset);
    for (const event of getOccurrences(events, day)) {
      const key = `${event.id}:${dateKey(day)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      widgetEvents.push({
        id: event.id,
        title: truncateTitle(event.title),
        at: occurrenceAt(event, day),
        placeName: event.place_name ?? null,
      });
      if (widgetEvents.length >= WIDGET_MAX_EVENTS) break;
    }
    if (widgetEvents.length >= WIDGET_MAX_EVENTS) break;
  }
  widgetEvents.sort((left, right) => left.at.localeCompare(right.at));

  const widgetTodos: WidgetTodoItem[] = todos
    .filter(todo => !todo.completed)
    .sort((left, right) => {
      const leftDue = left.due_at ? Date.parse(left.due_at) : Number.POSITIVE_INFINITY;
      const rightDue = right.due_at ? Date.parse(right.due_at) : Number.POSITIVE_INFINITY;
      if (leftDue !== rightDue) return leftDue - rightDue;
      return right.id - left.id;
    })
    .slice(0, WIDGET_MAX_TODOS)
    .map(todo => ({
      id: todo.id,
      title: truncateTitle(todo.title),
      dueAt: todo.due_at ?? null,
    }));

  return {
    version: 1,
    generatedAt: now.toISOString(),
    accountId,
    events: widgetEvents,
    todos: widgetTodos,
    pendingSync,
    activeTab: 'events',
  };
}

/** 组件内乐观打勾：立即移除待办并记下待同步动作。 */
export function completeTodoInWidget(
  data: WidgetData,
  todoId: number,
  accountId: number,
): WidgetData {
  if (data.accountId != null && data.accountId !== accountId) return data;
  if (!data.todos.some(todo => todo.id === todoId)) return data;
  const exists = data.pendingSync.some(item => item.id === todoId && item.accountId === accountId);
  return {
    ...data,
    todos: data.todos.filter(todo => todo.id !== todoId),
    pendingSync: exists ? data.pendingSync : [...data.pendingSync, { id: todoId, accountId }],
  };
}

/**
 * iOS 组件点击后会把新 props 写回当前时间线条目。App 打开时取
 * “时间不晚于 now 的最新条目”中的 pendingSync，避免采用未来快照。
 */
export function latestPendingSync(entries: WidgetTimelineLike[], now: Date = new Date()): WidgetPendingTodo[] {
  const cutoff = now.getTime();
  const current = entries
    .map(entry => ({ entry, time: new Date(entry.date).getTime() }))
    .filter(item => Number.isFinite(item.time) && item.time <= cutoff)
    .sort((left, right) => right.time - left.time)[0]?.entry;
  const pending = current?.props?.pendingSync;
  if (!Array.isArray(pending)) return [];
  const seen = new Set<string>();
  const result: WidgetPendingTodo[] = [];
  for (const item of pending) {
    if (!item || !Number.isInteger(item.id) || !Number.isInteger(item.accountId)) continue;
    const key = `${item.accountId}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ id: item.id, accountId: item.accountId });
  }
  return result;
}

export function mergePendingSync(
  left: WidgetPendingTodo[],
  right: WidgetPendingTodo[],
): WidgetPendingTodo[] {
  const seen = new Set<string>();
  const result: WidgetPendingTodo[] = [];
  for (const item of [...left, ...right]) {
    const key = `${item.accountId}:${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function todayWidgetEvents(data: WidgetData, now: Date = new Date()): WidgetEventItem[] {
  const today = dateKey(now);
  return data.events.filter(event => dateKey(new Date(event.at)) === today);
}

export function upcomingWidgetEvents(data: WidgetData, now: Date = new Date()): WidgetEventItem[] {
  const today = dateKey(now);
  return data.events.filter(event => dateKey(new Date(event.at)) > today);
}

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

export function formatWidgetDue(dueAt: string | null | undefined, now: Date = new Date()): string | null {
  if (!dueAt) return null;
  const date = new Date(dueAt);
  if (!Number.isFinite(date.getTime())) return null;
  return `${formatWidgetDay(dueAt, now)} ${formatWidgetTime(dueAt)}`;
}

/** Android 原生组件待同步勾选；旧版队列没有 accountId，运行时按当前账号处理。 */
export type AndroidWidgetPendingAction = { id: number; accountId: number | null };

export function parseAndroidWidgetPendingActions(serialized: string): AndroidWidgetPendingAction[] {
  try {
    const parsed: unknown = JSON.parse(serialized || '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: AndroidWidgetPendingAction[] = [];
    for (const value of parsed) {
      let id: number | null = null;
      let accountId: number | null = null;
      if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
        id = value;
      } else if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>;
        if (typeof record.id === 'number' && Number.isSafeInteger(record.id) && record.id > 0) {
          id = record.id;
        }
        if (typeof record.accountId === 'number' && Number.isSafeInteger(record.accountId) && record.accountId > 0) {
          accountId = record.accountId;
        }
      }
      if (id == null) continue;
      const key = `${accountId ?? 0}:${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ id, accountId });
    }
    return result;
  } catch {
    return [];
  }
}

export function pendingActionsForAccount(
  actions: ReadonlyArray<AndroidWidgetPendingAction>,
  accountId: number,
): AndroidWidgetPendingAction[] {
  return actions.filter(action => action.accountId == null || action.accountId === accountId);
}
