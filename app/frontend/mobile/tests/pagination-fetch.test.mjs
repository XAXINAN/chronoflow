// 分页请求与合并的集成测试（第 11 项，不依赖 React）。
//
// 用假的 fetch 模拟服务端：数组响应体 + X-Total-Count / X-Limit / X-Offset / X-Has-More。
// 验证 useUserData 使用的同一条链路：apiPage 解析响应头 → collectPages 翻页 → 合并。
import assert from 'node:assert/strict';
import { API_URL, apiPage } from '../src/shared/services/api.ts';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_FETCHES, collectPages } from '../src/shared/domain/pagination.ts';

const originalFetch = globalThis.fetch;
try {
  // --- 1200 条记录，每页 500 ---
  const total = 1200;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    const offset = Number(new URL(String(url)).searchParams.get('offset'));
    const items = Array.from({ length: Math.min(DEFAULT_PAGE_LIMIT, total - offset) }, (_, index) => ({
      id: total - (offset + index), // 模拟服务端稳定排序（例如 start_at DESC, id DESC）
      title: `item-${offset + index}`,
    }));
    return {
      ok: true,
      status: 200,
      json: async () => items,
      headers: new Headers({
        'X-Total-Count': String(total),
        'X-Limit': String(DEFAULT_PAGE_LIMIT),
        'X-Offset': String(offset),
        'X-Has-More': String(offset + items.length < total),
      }),
    };
  };

  const result = await collectPages(async offset => {
    const { data, page } = await apiPage(
      `/events?limit=${DEFAULT_PAGE_LIMIT}&offset=${offset}`,
      'token',
      {},
      { offset, limit: DEFAULT_PAGE_LIMIT },
    );
    return { items: data, hasMore: page.hasMore, offset };
  });

  assert.equal(result.status, 'complete');
  assert.equal(result.items.length, total, '超过 500 条时必须合并全部页');
  assert.equal(result.pages, 3);
  assert.deepEqual(
    calls.map(url => new URL(url).searchParams.get('offset')),
    ['0', '500', '1000'],
    'offset 按 500 递增',
  );
  assert.ok(calls.every(url => url.startsWith(API_URL)), '请求走统一 API 前缀');
  assert.equal(calls[0].includes('limit=500'), true);
  // 顺序稳定：服务端顺序被完整保留（这里是 id 递减）。
  assert.equal(result.items[0].id, total);
  assert.equal(result.items[total - 1].id, 1);
  // 无重复。
  assert.equal(new Set(result.items.map(item => item.id)).size, total);

  // --- 命中客户端硬上限：显式 truncated ---
  globalThis.fetch = async url => {
    const offset = Number(new URL(String(url)).searchParams.get('offset'));
    return {
      ok: true,
      status: 200,
      json: async () => Array.from({ length: DEFAULT_PAGE_LIMIT }, (_, index) => ({ id: offset + index })),
      headers: new Headers({ 'X-Total-Count': '20000', 'X-Limit': '500', 'X-Offset': String(offset), 'X-Has-More': 'true' }),
    };
  };
  const truncated = await collectPages(async offset => {
    const { data, page } = await apiPage(`/todos?limit=500&offset=${offset}`, 'token', {}, { offset, limit: 500 });
    return { items: data, hasMore: page.hasMore, offset };
  }, { maxPages: 2 });
  assert.equal(truncated.status, 'truncated');
  assert.equal(truncated.pages, 2);
  assert.equal(truncated.items.length, 2 * DEFAULT_PAGE_LIMIT);
  assert.equal(MAX_PAGE_FETCHES, 40);

  // --- 单页（少于 500）：只发一次请求 ---
  let singleCalls = 0;
  globalThis.fetch = async () => {
    singleCalls += 1;
    return {
      ok: true,
      status: 200,
      json: async () => [{ id: 1 }],
      headers: new Headers({ 'X-Total-Count': '1', 'X-Limit': '500', 'X-Offset': '0', 'X-Has-More': 'false' }),
    };
  };
  const single = await collectPages(async offset => {
    const { data, page } = await apiPage('/events?limit=500&offset=0', 'token', {}, { offset, limit: 500 });
    return { items: data, hasMore: page.hasMore, offset };
  });
  assert.equal(single.status, 'complete');
  assert.equal(single.items.length, 1);
  assert.equal(singleCalls, 1);

  // --- 响应头缺失（旧服务端）：按条目数推断 hasMore，不能只看一页就停 ---
  globalThis.fetch = async url => {
    const offset = Number(new URL(String(url)).searchParams.get('offset'));
    return {
      ok: true,
      status: 200,
      json: async () => Array.from({ length: 500 }, (_, index) => ({ id: offset + index })),
      headers: new Headers(),
    };
  };
  const guessed = await collectPages(async offset => {
    const { data, page } = await apiPage(`/events?limit=500&offset=${offset}`, 'token', {}, { offset, limit: 500 });
    return { items: data, hasMore: page.hasMore, offset };
  }, { maxPages: 2 });
  assert.equal(guessed.status, 'truncated', '没有分页头时按 count>=limit 继续请求，达到上限后显式截断');
  assert.equal(guessed.items.length, 1000);
} finally {
  globalThis.fetch = originalFetch;
}

console.log('pagination fetch integration tests passed');
