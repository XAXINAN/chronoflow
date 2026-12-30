import type { EventItem, GroupEventItem, GroupTodoItem, TodoItem } from '../../shared/models/api';
import { nextOccurrence } from '../calendar/schedule';
import { urgencyGroupForHours } from '../../shared/domain/urgency';

export const TASK_BAR_GROUP_KEYS = ['urgent', 'soon', 'upcoming', 'planned', 'later', 'unscheduled'] as const;
export type TaskBarGroupKey = typeof TASK_BAR_GROUP_KEYS[number];

export type TaskBarItem = {
  key: string;
  kind: 'event' | 'todo';
  source: 'personal' | 'group';
  /** 群事项的群名称；个人事项省略。用于任务条和通知卡区分来源。 */
  groupName?: string;
  id: number;
  title: string;
  /** 绝对时间。原生端按它重新分组，不依赖 App 是否一直活着。 */
  at: string | null;
  canComplete: boolean;
};

export type TaskBarPayload = {
  version: 1;
  generatedAt: string;
  timeZone: string;
  items: TaskBarItem[];
};

export type TaskBarSummary = {
  total: number;
  personal: number;
  overdue: number;
};

type BuildInput = {
  events: ReadonlyArray<EventItem>;
  todos: ReadonlyArray<TodoItem>;
  groupEvents?: ReadonlyArray<GroupEventItem>;
  groupTodos?: ReadonlyArray<GroupTodoItem>;
  currentUserId?: number | null;
  now?: number;
  timeZone?: string;
};

function validTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function nextEventTime(event: EventItem, now: number): number | null {
  const next = nextOccurrence(event, new Date(now));
  return next && Number.isFinite(next.getTime()) ? next.getTime() : null;
}

function normalizeGroupName(value: string | null | undefined): string | undefined {
  const name = value?.trim();
  return name ? name.slice(0, 100) : undefined;
}

function isVisibleGroupItem(
  item: Pick<GroupEventItem, 'in_audience' | 'can_manage' | 'publisher_id'>,
  currentUserId: number | null,
): boolean {
  // 服务端只会返回当前用户可见的群事项；in_audience 对发布者和管理员会是 false，
  // 不能单独作为可见性条件，否则自己发布的群日程/群待办会被任务条误排除。
  return item.in_audience
    || item.can_manage
    || (currentUserId != null && item.publisher_id === currentUserId);
}

/**
 * 统一任务条的输入。
 *
 * 规则：
 * - 已完成的待办不进入任务条。
 * - 日程只展示开始时间在当前时间之后的下一次发生；到开始时间后自动移出任务条。
 * - 逾期待办继续留在「紧急」并由原生端标注逾期，不静默丢弃。
 * - 没有截止时间的待办都不进任务条，任务条只呈现能排出先后的事。
 * - 重复日程取“当前时间之后的下一次发生”，而不是原始 start_at。
 * - 群事项展示当前用户可见（接收对象、发布者或管理员）且尚未完成/尚未开始的内容。
 */
export function buildTaskBarPayload({
  events,
  todos,
  groupEvents = [],
  groupTodos = [],
  currentUserId = null,
  now = Date.now(),
  timeZone = 'Asia/Shanghai',
}: BuildInput): TaskBarPayload {
  const items: TaskBarItem[] = [];

  for (const event of events) {
    const at = nextEventTime(event, now);
    if (at === null || at < now) continue;
    items.push({
      key: `personal-event:${event.id}`,
      kind: 'event',
      source: 'personal',
      id: event.id,
      title: event.title,
      at: new Date(at).toISOString(),
      canComplete: false,
    });
  }

  for (const todo of todos) {
    if (todo.completed) continue;
    const at = validTime(todo.due_at);
    // 没有截止时间的待办不进任务条：任务条只服务有时间的事，这类待办留给 App 自己展示。
    if (at === null) continue;
    items.push({
      key: `personal-todo:${todo.id}`,
      kind: 'todo',
      source: 'personal',
      id: todo.id,
      title: todo.title,
      at: at === null ? null : new Date(at).toISOString(),
      canComplete: true,
    });
  }

  // 服务端会把重复日程展开成多次 occurrence；任务条只展示每个日程的下一次发生。
  const nextGroupEvents = new Map<number, { at: number; event: GroupEventItem }>();
  for (const event of groupEvents) {
    if (!isVisibleGroupItem(event, currentUserId)) continue;
    const at = validTime(event.start_at ?? event.end_at);
    if (at === null || at < now) continue;
    const current = nextGroupEvents.get(event.id);
    if (!current || at < current.at) nextGroupEvents.set(event.id, { at, event });
  }
  for (const { at, event } of nextGroupEvents.values()) {
    const groupName = normalizeGroupName(event.group_name);
    items.push({
      key: `group-event:${event.id}:${event.occurrence_date}`,
      kind: 'event',
      source: 'group',
      ...(groupName ? { groupName } : {}),
      id: event.id,
      title: event.title,
      at: new Date(at).toISOString(),
      canComplete: false,
    });
  }

  for (const todo of groupTodos) {
    if (!isVisibleGroupItem(todo, currentUserId)) continue;
    if (todo.completed) continue;
    const at = validTime(todo.due_at);
    if (at === null) continue;
    const groupName = normalizeGroupName(todo.group_name);
    items.push({
      key: `group-todo:${todo.id}`,
      kind: 'todo',
      source: 'group',
      ...(groupName ? { groupName } : {}),
      id: todo.id,
      title: todo.title,
      at: new Date(at).toISOString(),
      canComplete: todo.can_complete,
    });
  }

  const seen = new Set<string>();
  items.sort((left, right) => {
    const leftTime = validTime(left.at) ?? Number.POSITIVE_INFINITY;
    const rightTime = validTime(right.at) ?? Number.POSITIVE_INFINITY;
    if (leftTime !== rightTime) return leftTime - rightTime;
    if (left.kind !== right.kind) return left.kind === 'event' ? -1 : 1;
    return left.title.localeCompare(right.title, 'zh-CN');
  });

  return {
    version: 1,
    generatedAt: new Date(now).toISOString(),
    timeZone,
    items: items.filter(item => {
      if (seen.has(item.key)) return false;
      seen.add(item.key);
      return true;
    }),
  };
}

/** 和 Android 原生端的五色边界保持同一规则，供文档和测试使用。 */
export function taskBarGroupFor(at: string | null, now = Date.now()): TaskBarGroupKey {
  const time = validTime(at);
  if (time === null) return 'unscheduled';
  return urgencyGroupForHours((time - now) / 3_600_000);
}

/** 任务条设置页使用的状态摘要；待同步勾选不重复计入可显示事项。 */
export function summarizeTaskBarPayload(
  items: ReadonlyArray<TaskBarItem>,
  pendingKeys: ReadonlySet<string> = new Set(),
  now = Date.now(),
): TaskBarSummary {
  let total = 0;
  let personal = 0;
  let overdue = 0;
  for (const item of items) {
    if (pendingKeys.has(item.key)) continue;
    total += 1;
    if (item.source === 'personal') personal += 1;
    const at = validTime(item.at);
    if (item.kind === 'todo' && at !== null && at < now) overdue += 1;
  }
  return { total, personal, overdue };
}

/** 与原生端一致：按数量比例分配，同时保证每个色段有最小可见宽度。 */
export function taskBarSegmentWidths(
  counts: ReadonlyArray<number>,
  available: number,
  minWidth = 0,
): number[] {
  const positive = counts.filter(count => count > 0);
  if (!positive.length || !(available > 0)) return [];
  const total = positive.reduce((sum, count) => sum + count, 0);
  if (total <= 0) return [];
  const minSegment = Math.max(0, Math.min(minWidth, available / positive.length));
  if (minSegment === 0) return positive.map(count => available * count / total);

  const widths = positive.map(() => 0);
  const locked = positive.map(() => false);
  let remainingAvailable = available;
  let remainingCount = total;
  let remainingGroups = positive.length;
  for (let pass = 0; pass < positive.length; pass += 1) {
    let changed = false;
    for (let index = 0; index < positive.length; index += 1) {
      if (locked[index]) continue;
      const width = remainingAvailable * positive[index] / remainingCount;
      if (width < minSegment) {
        widths[index] = minSegment;
        locked[index] = true;
        remainingAvailable -= minSegment;
        remainingCount -= positive[index];
        remainingGroups -= 1;
        changed = true;
      }
    }
    if (!changed) break;
  }
  if (remainingGroups > 0 && remainingAvailable > 0 && remainingCount > 0) {
    for (let index = 0; index < positive.length; index += 1) {
      if (!locked[index]) widths[index] = remainingAvailable * positive[index] / remainingCount;
    }
  }
  const sum = widths.reduce((totalWidth, width) => totalWidth + width, 0);
  if (sum > 0 && Math.abs(sum - available) > 1e-3) {
    widths[widths.length - 1] += available - sum;
  }
  return widths;
}
