import type { EventItem } from '../../shared/models/api';

export type OrganizationContent = { id: number; tenantId: number; organizationName: string; kind: 'event' | 'todo'; title: string; notes: string | null; scheduledAt: string | null; completed: boolean };
export type CalendarOrganization = { id: number; name: string; code?: string };
export type DepartmentIdentity = { tenantId: number; organizationName: string; organizationCode?: string };

export function calendarOrganizations(items: OrganizationContent[], identities: DepartmentIdentity[] = []): CalendarOrganization[] {
  const organizations = new Map<number, CalendarOrganization>();
  for (const identity of identities) if (Number.isSafeInteger(identity.tenantId) && identity.tenantId > 0) organizations.set(identity.tenantId, { id: identity.tenantId, name: identity.organizationName, code: identity.organizationCode });
  for (const item of items) if (item.kind === 'event' && item.scheduledAt && !organizations.has(item.tenantId)) organizations.set(item.tenantId, { id: item.tenantId, name: item.organizationName });
  return Array.from(organizations.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN') || a.id - b.id);
}

export function organizationCalendarEvents(items: OrganizationContent[], hidden: ReadonlySet<number>): EventItem[] {
  return items.filter(item => item.kind === 'event' && item.scheduledAt && Number.isFinite(new Date(item.scheduledAt).getTime()) && !hidden.has(item.tenantId)).map(item => ({
    id: -item.id, user_id: 0, title: item.title, start_at: item.scheduledAt!, notes: item.notes,
    recurrence: null, skipped_dates: [], organization_name: item.organizationName,
  }));
}

/** 任务条与日历共用同一套隐藏组织偏好。 */
export function visibleOrganizationContent(items: OrganizationContent[], hidden: ReadonlySet<number>): OrganizationContent[] {
  return items.filter(item => !hidden.has(item.tenantId));
}
export const hiddenOrganizationsKey = (userId: number) => `chronoflow-calendar-hidden-organizations-v1-${userId}`;

/** 组织待办（与个人待办 TodoItem 完全分离，避免两个数据源混用）。 */
export type OrganizationTodo = { id: number; tenantId: number; organizationName: string; title: string; notes: string | null; completed: boolean };

/** 服务端分页大小，与 OrganizationContentController 的默认 limit 一致。 */
export const ORGANIZATION_CONTENT_PAGE_SIZE = 100;
/**
 * 最多读取 6 页（600 条）。组织内容可能长期增长，不能无限翻页：
 * 超过后停止并标记 truncated，由界面提示"只加载了近期内容"。
 */
export const ORGANIZATION_CONTENT_MAX_PAGES = 6;
/** 组织日程只保留过去 31 天到未来 366 天。 */
export const ORGANIZATION_CONTENT_PAST_MS = 31 * 24 * 60 * 60 * 1000;
export const ORGANIZATION_CONTENT_FUTURE_MS = 366 * 24 * 60 * 60 * 1000;

export type OrganizationContentWindow = { from: number; to: number };

/** 日历使用的时间窗口；组织待办没有时间，不受窗口限制。 */
export function organizationContentWindow(now: Date = new Date()): OrganizationContentWindow {
  const time = now.getTime();
  return { from: time - ORGANIZATION_CONTENT_PAST_MS, to: time + ORGANIZATION_CONTENT_FUTURE_MS };
}

export function organizationContentInWindow(item: OrganizationContent, window: OrganizationContentWindow): boolean {
  if (item.scheduledAt == null) return true;
  const time = new Date(item.scheduledAt).getTime();
  if (!Number.isFinite(time)) return false;
  return time >= window.from && time <= window.to;
}

export type OrganizationContentPage = (before: number | undefined, signal: AbortSignal) => Promise<OrganizationContent[]>;

export type OrganizationContentLoadOptions = {
  now?: Date;
  pageSize?: number;
  maxPages?: number;
  /** 取消信号：账号切换 / 新的刷新会 abort。 */
  signal: AbortSignal;
  /** 代次校验：每页请求前后都检查，过期请求立即停止，不再继续翻页。 */
  isCurrent: () => boolean;
};

export type OrganizationContentLoad =
  | { status: 'ok'; items: OrganizationContent[]; pages: number; truncated: boolean }
  | { status: 'cancelled'; items: []; pages: number; truncated: false };

/**
 * 受限、可取消的分页加载。
 *
 * - 每页前后都检查 signal / isCurrent，账号切换或新刷新时**立即停止继续请求**；
 * - 只保留时间窗口内的日程与全部无时间的待办；
 * - 页数有上限，整页都早于窗口时提前结束（服务端按 id 倒序，更旧的只会更早）。
 */
export async function loadOrganizationContent(
  fetchPage: OrganizationContentPage,
  options: OrganizationContentLoadOptions,
): Promise<OrganizationContentLoad> {
  const { now = new Date(), pageSize = ORGANIZATION_CONTENT_PAGE_SIZE, maxPages = ORGANIZATION_CONTENT_MAX_PAGES, signal, isCurrent } = options;
  const window = organizationContentWindow(now);
  const items: OrganizationContent[] = [];
  const seen = new Set<number>();
  let before: number | undefined;
  let pages = 0;
  let truncated = false;
  const cancelled = (): OrganizationContentLoad => ({ status: 'cancelled', items: [], pages, truncated: false });

  for (;;) {
    if (signal.aborted || !isCurrent()) return cancelled();
    const page = await fetchPage(before, signal);
    if (signal.aborted || !isCurrent()) return cancelled();
    if (!Array.isArray(page)) throw new Error('Unknown organization content response');
    pages += 1;
    for (const item of page) {
      if (!item || !Number.isSafeInteger(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      if (organizationContentInWindow(item, window)) items.push(item);
      else truncated = true;
    }
    if (page.length < pageSize) break;
    const next = page[page.length - 1].id;
    if (before != null && next >= before) throw new Error('Invalid organization content pagination');
    before = next;
    const dated = page.filter(item => item.scheduledAt != null);
    if (dated.length === page.length && dated.every(item => {
      const time = new Date(item.scheduledAt as string).getTime();
      return Number.isFinite(time) && time < window.from;
    })) {
      // 整页都是窗口之前的日程：后续分页只会更旧。
      truncated = true;
      break;
    }
    if (pages >= maxPages) {
      truncated = true;
      break;
    }
  }
  return { status: 'ok', items, pages, truncated };
}

/** 组织待办列表：不完成在前，同组按 id 倒序（新发布的在上）。 */
export function organizationTodos(items: OrganizationContent[]): OrganizationTodo[] {
  return items
    .filter(item => item.kind === 'todo')
    .map(item => ({ id: item.id, tenantId: item.tenantId, organizationName: item.organizationName, title: item.title, notes: item.notes, completed: item.completed }))
    .sort((a, b) => Number(a.completed) - Number(b.completed) || b.id - a.id);
}
