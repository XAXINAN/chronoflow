// 列表分页（第 11 项）：多页合并、顺序稳定、去重、达到上限的行为。
import assert from 'node:assert/strict';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_FETCHES,
  collectPages,
  parsePageMeta,
} from '../src/shared/domain/pagination.ts';

assert.equal(DEFAULT_PAGE_LIMIT, 500);
assert.equal(MAX_PAGE_FETCHES, 40);

const headers = values => ({ get: name => (name in values ? values[name] : null) });

// --- 响应头解析 ---
assert.deepEqual(
  parsePageMeta(headers({ 'X-Total-Count': '1200', 'X-Limit': '500', 'X-Offset': '0', 'X-Has-More': 'true' }), { count: 500, offset: 0, limit: 500 }),
  { total: 1200, limit: 500, offset: 0, hasMore: true },
);
assert.deepEqual(
  parsePageMeta(headers({ 'X-Total-Count': '1200', 'X-Limit': '500', 'X-Offset': '1000', 'X-Has-More': 'false' }), { count: 200, offset: 1000, limit: 500 }),
  { total: 1200, limit: 500, offset: 1000, hasMore: false },
);
// 缺少 X-Has-More 时用 total 推断。
assert.equal(
  parsePageMeta(headers({ 'X-Total-Count': '1200', 'X-Limit': '500', 'X-Offset': '0' }), { count: 500, offset: 0, limit: 500 }).hasMore,
  true,
);
assert.equal(
  parsePageMeta(headers({ 'X-Total-Count': '1200', 'X-Limit': '500', 'X-Offset': '1000' }), { count: 200, offset: 1000, limit: 500 }).hasMore,
  false,
);
// 完全没有分页头（旧服务端）：按 count>=limit 推断，宁可多请求一次也不能漏数据。
assert.deepEqual(
  parsePageMeta(headers({}), { count: 500, offset: 0, limit: 500 }),
  { total: null, limit: 500, offset: 0, hasMore: true },
);
assert.equal(parsePageMeta(headers({}), { count: 10, offset: 0, limit: 500 }).hasMore, false);
// 非法头部值回退到兜底值，不产生 NaN。
assert.deepEqual(
  parsePageMeta(headers({ 'X-Total-Count': 'abc', 'X-Limit': '0', 'X-Offset': '-5', 'X-Has-More': 'maybe' }), { count: 10, offset: 3, limit: 100 }),
  { total: null, limit: 100, offset: 3, hasMore: false },
);

// --- 多页合并 ---
{
  const pages = [
    { ids: [5, 4], hasMore: true },
    { ids: [3, 2], hasMore: true },
    { ids: [1], hasMore: false },
  ];
  const offsets = [];
  const result = await collectPages(async offset => {
    offsets.push(offset);
    const page = pages[offsets.length - 1];
    return { items: page.ids.map(id => ({ id, title: `t${id}` })), hasMore: page.hasMore, offset };
  });
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.items.map(item => item.id), [5, 4, 3, 2, 1], '合并顺序必须与服务端顺序一致');
  assert.deepEqual(offsets, [0, 2, 4], 'offset 按已取条目数递增');
  assert.equal(result.pages, 3);
}

// --- 去重：翻页期间插入导致重复条目 ---
{
  const pages = [
    { ids: [9, 7], hasMore: true },
    { ids: [7, 5], hasMore: true },
    { ids: [5, 3], hasMore: false },
  ];
  let calls = 0;
  const result = await collectPages(async offset => {
    const page = pages[calls];
    calls += 1;
    return { items: page.ids.map(id => ({ id, title: `t${id}` })), hasMore: page.hasMore, offset };
  });
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.items.map(item => item.id), [9, 7, 5, 3], '重复 id 只保留第一次出现');
}

// --- 无效条目 / 重复 id 被跳过，顺序不被打乱 ---
{
  const result = await collectPages(async offset => ({
    items: offset === 0 ? [{ id: 2 }, { id: 2 }, { id: Number.NaN }, { id: 1 }] : [{ id: 1 }, { id: 0 }],
    hasMore: offset === 0,
    offset,
  }));
  assert.deepEqual(result.items.map(item => item.id), [2, 1, 0]);
}

// --- 达到硬上限：显式返回 truncated，而不是当成完整数据 ---
{
  let calls = 0;
  const result = await collectPages(async offset => {
    calls += 1;
    return { items: [{ id: calls }], hasMore: true, offset };
  }, { maxPages: 3 });
  assert.equal(result.status, 'truncated');
  assert.equal(calls, 3);
  assert.deepEqual(result.items.map(item => item.id), [1, 2, 3]);
}

// --- 服务端"还有更多"却没有返回条目：停止，不死循环 ---
{
  let calls = 0;
  const result = await collectPages(async offset => {
    calls += 1;
    return { items: [], hasMore: true, offset };
  });
  assert.equal(result.status, 'truncated');
  assert.equal(calls, 1);
}

// --- 取消（账号切换 / 新刷新）立即生效，不再继续发请求 ---
{
  let current = true;
  let calls = 0;
  const result = await collectPages(async offset => {
    calls += 1;
    current = false;
    return { items: [{ id: 1 }], hasMore: true, offset };
  }, { isCurrent: () => current });
  assert.equal(result.status, 'cancelled');
  assert.deepEqual(result.items, []);
  assert.equal(calls, 1, '取消后不能再请求下一页');
}
{
  let calls = 0;
  const result = await collectPages(async offset => {
    calls += 1;
    return { items: [{ id: 1 }], hasMore: false, offset };
  }, { isCurrent: () => false });
  assert.equal(result.status, 'cancelled');
  assert.equal(calls, 0);
}

// --- 空列表 ---
{
  const result = await collectPages(async offset => ({ items: [], hasMore: false, offset }));
  assert.equal(result.status, 'complete');
  assert.deepEqual(result.items, []);
}

console.log('pagination tests passed');
