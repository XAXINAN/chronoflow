/**
 * 列表分页的纯逻辑（可单元测试）。
 *
 * 服务端契约（第 11 项）：
 *   - `GET /events`、`GET /todos` 仍返回 JSON 数组；
 *   - 支持 `limit` / `offset`，默认且最大 500；
 *   - 分页信息在响应头 `X-Total-Count`、`X-Limit`、`X-Offset`、`X-Has-More`。
 *
 * 客户端必须显式处理 `X-Has-More`，不能假设一页就是全部数据。
 */

export const DEFAULT_PAGE_LIMIT = 500;
/**
 * 客户端安全上限：最多翻 40 页（20,000 条）。
 * 达到上限仍有 X-Has-More 时返回 truncated，由界面明确告知数据不完整，
 * 而不是静默丢弃（否则日历与提醒会悄悄少数据）。
 */
export const MAX_PAGE_FETCHES = 40;

export type PageMeta = { total: number | null; limit: number | null; offset: number; hasMore: boolean };

export type PageSlice<T> = { items: T[]; hasMore: boolean; offset: number };

export type PageFetch<T> = (offset: number) => Promise<PageSlice<T>>;

export type CollectedPages<T> =
  | { status: 'complete'; items: T[]; pages: number }
  | { status: 'truncated'; items: T[]; pages: number }
  | { status: 'cancelled'; items: T[]; pages: number };

export type HeaderReader = { get(name: string): string | null };

const integer = (headers: HeaderReader, name: string): number | null => {
  const raw = headers.get(name);
  if (raw == null || raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
};

/**
 * 解析分页响应头。缺失或非法时用兜底值推断：
 *   - `hasMore`：优先取头部；否则用 total（offset+count<total）；再否则用 count>=limit。
 */
export function parsePageMeta(
  headers: HeaderReader,
  fallback: { count: number; offset: number; limit: number },
): PageMeta {
  const totalRaw = integer(headers, 'X-Total-Count');
  const total = totalRaw != null && totalRaw >= 0 ? totalRaw : null;
  const limitRaw = integer(headers, 'X-Limit');
  const limit = limitRaw != null && limitRaw > 0 ? limitRaw : fallback.limit;
  const offsetRaw = integer(headers, 'X-Offset');
  const offset = offsetRaw != null && offsetRaw >= 0 ? offsetRaw : fallback.offset;
  const flag = (headers.get('X-Has-More') || '').trim().toLowerCase();
  const hasMore = flag === 'true'
    ? true
    : flag === 'false'
      ? false
      : total != null
        ? offset + fallback.count < total
        : fallback.count >= limit;
  return { total, limit, offset, hasMore };
}

/**
 * 顺序拉取所有分页，并按 id 去重、保持服务端顺序。
 *
 * 服务端排序稳定（events: start_at,id；todos: completed,created_at,id），因此合并顺序与
 * 一次返回全部记录一致。翻页期间若有新数据插入导致 offset 漂移，重复项会被去重，
 * 已取到的条目不会重复。
 *
 * `isCurrent` 让账号切换 / 新刷新能立即停止翻页；`maxPages` 是硬安全上限。
 */
export async function collectPages<T extends { id: number }>(
  fetchPage: PageFetch<T>,
  options: { maxPages?: number; isCurrent?: () => boolean } = {},
): Promise<CollectedPages<T>> {
  const maxPages = Number.isSafeInteger(options.maxPages) && (options.maxPages as number) > 0
    ? options.maxPages as number
    : MAX_PAGE_FETCHES;
  const isCurrent = options.isCurrent ?? (() => true);
  const seen = new Set<number>();
  const items: T[] = [];
  let offset = 0;
  let pages = 0;

  for (;;) {
    if (!isCurrent()) return { status: 'cancelled', items: [], pages };
    const page = await fetchPage(offset);
    if (!isCurrent()) return { status: 'cancelled', items: [], pages };
    pages += 1;
    if (!page || !Array.isArray(page.items)) throw new Error('分页响应无效');
    for (const item of page.items) {
      if (!item || !Number.isSafeInteger(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    if (!page.hasMore) return { status: 'complete', items, pages };
    if (pages >= maxPages) return { status: 'truncated', items, pages };
    const next = offset + page.items.length;
    // 服务端声称还有更多但没有返回任何条目：显式停止，避免死循环。
    if (next <= offset) return { status: 'truncated', items, pages };
    offset = next;
  }
}
