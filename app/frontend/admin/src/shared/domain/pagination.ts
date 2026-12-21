import type { PageResponse } from '../models/api';

/**
 * 分页契约工具：后端列表接口统一返回 `{ total, items }`，并接受 `page/size`。
 *
 * 这些函数是纯函数，便于在 Node 测试里验证响应解析、查询参数编码
 * 以及“页码切换时旧响应不得覆盖新页”的代次守卫。
 */
/** 读取并校验 `{ total, items }`；响应形态不符时抛出可展示的错误，避免直接崩溃。 */
export function readPage<T>(payload: unknown): PageResponse<T> {
  if (!payload || typeof payload !== 'object') throw new Error('列表响应格式异常：缺少 items 与 total');
  const record = payload as { total?: unknown; items?: unknown };
  if (!Array.isArray(record.items)
    || typeof record.total !== 'number'
    || !Number.isFinite(record.total)
    || record.total < 0) {
    throw new Error('列表响应格式异常：缺少 items 与 total');
  }
  return { total: record.total, items: record.items as T[] };
}

/** 读取并校验一次性返回的数组列表（管理员接口不分页）。 */
export function readList<T>(payload: unknown): T[] {
  if (!Array.isArray(payload)) throw new Error('列表响应格式异常：应为数组');
  return payload as T[];
}

/** 生成带 page/size 与可选筛选条件的查询串（自动编码、跳过空值）。 */
export function pageQuery(page: number, size: number, filters: Record<string, string | number | null | undefined> = {}): string {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  for (const [key, value] of Object.entries(filters)) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (!text) continue;
    params.set(key, text);
  }
  return params.toString();
}
