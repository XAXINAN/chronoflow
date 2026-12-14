import type { EventItem, TodoItem } from '../../shared/models/api';
import type { OrganizationContent } from '../organizations/organizationCalendar';
import { nextOccurrence } from '../calendar/schedule';

export const TASK_BAR_GROUP_KEYS = ['urgent', 'soon', 'upcoming', 'planned', 'later', 'unscheduled'] as const;
export type TaskBarGroupKey = typeof TASK_BAR_GROUP_KEYS[number];

export type TaskBarItem = {
  key: string;
  kind: 'event' | 'todo';
  source: 'personal' | 'organization';
  id: number;
  title: string;
  /** 绝对时间。原生端按它重新分组，不依赖 App 是否一直活着。 */
  at: string | null;
  orgName: string | null;
  canComplete: boolean;
};

export type TaskBarPayload = {
  version: 1;
  generatedAt: string;
  timeZone: string;
  items: TaskBarItem[];
};

type BuildInput = {
  events: ReadonlyArray<EventItem>;
  todos: ReadonlyArray<TodoItem>;
  organizationItems: ReadonlyArray<OrganizationContent>;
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

/**
 * 统一任务条的输入。
 *
 * 规则：
 * - 已完成的待办不进入任务条；组织/个人只作为来源标记。
 * - 有截止时间的事项按绝对时间进入五色分组；已经过期的留在「紧急」并由原生端标注逾期，
 *   过期不等于不需要提醒，所以不静默丢弃。
 * - 没有截止时间的待办（个人或组织）都不进任务条，任务条只呈现能排出先后的事。
 * - 组织待办必须有截止时间才进入任务条，避免组织任务出现无法排序的条目。
 * - 重复日程取“当前时间之后的下一次发生”，而不是原始 start_at。
 */
export function buildTaskBarPayload({
  events,
  todos,
  organizationItems,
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
      orgName: null,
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
      orgName: null,
      canComplete: true,
    });
  }

  for (const content of organizationItems) {
    if (content.kind === 'todo' && content.completed) continue;
    const at = validTime(content.scheduledAt);
    // 组织待办没有截止时间时不进入任务条；个人待办仍可保留为待安排。
    if (content.kind === 'todo' && at === null) continue;
    if (content.kind === 'event' && at === null) continue;
    items.push({
      key: `organization-${content.kind}:${content.id}`,
      kind: content.kind,
      source: 'organization',
      id: content.id,
      title: content.title,
      at: at === null ? null : new Date(at).toISOString(),
      orgName: content.organizationName,
      canComplete: content.kind === 'todo',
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
  const hours = (time - now) / 3_600_000;
  if (hours <= 24) return 'urgent';
  if (hours <= 72) return 'soon';
  if (hours <= 168) return 'upcoming';
  if (hours <= 720) return 'planned';
  return 'later';
}
