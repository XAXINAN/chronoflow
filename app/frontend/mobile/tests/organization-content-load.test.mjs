// 组织内容受限加载（第 20 / 76 项）。
//
// 覆盖：
//  - 多页累积 + 时间窗口过滤
//  - 每页前后检查取消信号 / 代次（账号切换）——过期请求不再继续翻页
//  - 页数上限与"整页都早于窗口"的提前结束
//  - 组织待办单独成列，不混入个人 TodoItem 语义
import assert from 'node:assert/strict';
import {
  ORGANIZATION_CONTENT_MAX_PAGES,
  ORGANIZATION_CONTENT_PAGE_SIZE,
  organizationContentWindow,
  organizationTodos,
  loadOrganizationContent,
} from '../src/features/organizations/organizationCalendar.ts';

const now = new Date('2026-12-10T12:00:00Z');
const day = 24 * 60 * 60 * 1000;
const at = offsetDays => new Date(now.getTime() + offsetDays * day).toISOString();

const item = (id, overrides = {}) => ({
  id,
  tenantId: 12,
  organizationName: '甲部门',
  kind: 'event',
  title: `内容 ${id}`,
  notes: null,
  scheduledAt: at(1),
  completed: false,
  ...overrides,
});

const window = organizationContentWindow(now);
assert.equal(window.from, now.getTime() - 31 * day);
assert.equal(window.to, now.getTime() + 366 * day);

// --- 多页累积 + 窗口过滤 ---
{
  const pages = [
    [item(9), item(8), item(7)],
    [item(6, { scheduledAt: at(400) }), item(5, { kind: 'todo', scheduledAt: null }), item(4, { scheduledAt: at(-5) })],
    [item(3, { scheduledAt: at(-90) })],
  ];
  const requests = [];
  const loaded = await loadOrganizationContent(
    async (before, signal) => {
      assert.equal(signal.aborted, false);
      requests.push(before);
      return pages[requests.length - 1];
    },
    { now, pageSize: 3, maxPages: 5, signal: new AbortController().signal, isCurrent: () => true },
  );
  assert.equal(loaded.status, 'ok');
  // 400 天后的日程超出 366 天窗口，被丢弃；无时间的待办保留。
  assert.deepEqual(loaded.items.map(entry => entry.id), [9, 8, 7, 5, 4]);
  assert.deepEqual(requests, [undefined, 7, 4], '分页游标使用上一页最后一条 id');
  assert.equal(loaded.pages, 3);
  assert.equal(loaded.truncated, true, '存在窗口外内容时应提示只加载了近期内容');
}

// --- 每页之间取消：账号切换后不再发下一頁请求 ---
{
  let generation = 1;
  const myGeneration = generation;
  let calls = 0;
  const loaded = await loadOrganizationContent(
    async () => {
      calls += 1;
      // 第一页返回后账号被切换（代次变化）。
      generation += 1;
      return Array.from({ length: 3 }, (_, index) => item(30 - index));
    },
    { now, pageSize: 3, maxPages: 5, signal: new AbortController().signal, isCurrent: () => generation === myGeneration },
  );
  assert.equal(calls, 1, '代次变化后必须停止继续请求，而不是翻完所有页');
  assert.equal(loaded.status, 'cancelled');
  assert.deepEqual(loaded.items, []);
}

// --- abort 立即生效 ---
{
  const controller = new AbortController();
  let calls = 0;
  const loaded = await loadOrganizationContent(
    async () => {
      calls += 1;
      controller.abort();
      return Array.from({ length: 3 }, (_, index) => item(20 - index));
    },
    { now, pageSize: 3, maxPages: 5, signal: controller.signal, isCurrent: () => true },
  );
  assert.equal(calls, 1);
  assert.equal(loaded.status, 'cancelled');
}

// --- 页数上限 ---
{
  let calls = 0;
  const loaded = await loadOrganizationContent(
    async () => { calls += 1; return Array.from({ length: 2 }, (_, index) => item(100 - calls * 2 - index)); },
    { now, pageSize: 2, maxPages: 3, signal: new AbortController().signal, isCurrent: () => true },
  );
  assert.equal(calls, 3);
  assert.equal(loaded.pages, 3);
  assert.equal(loaded.truncated, true);
}

// --- 整页都早于窗口时提前结束（服务端按 id 倒序，更旧的只会更早） ---
{
  let calls = 0;
  const loaded = await loadOrganizationContent(
    async () => {
      calls += 1;
      if (calls === 1) return [item(3, { scheduledAt: at(-60) }), item(2, { scheduledAt: at(-61) })];
      return [item(1, { scheduledAt: at(-62) })];
    },
    { now, pageSize: 2, maxPages: 10, signal: new AbortController().signal, isCurrent: () => true },
  );
  assert.equal(calls, 1, '整页都早于窗口后不应继续翻页');
  assert.deepEqual(loaded.items, []);
  assert.equal(loaded.truncated, true);
}

// --- 分页游标倒退视为协议错误 ---
await assert.rejects(
  loadOrganizationContent(
    async before => (before == null
      ? Array.from({ length: 2 }, (_, index) => item(5 - index))
      : [item(5), item(4)]),
    { now, pageSize: 2, maxPages: 5, signal: new AbortController().signal, isCurrent: () => true },
  ),
  /Invalid organization content pagination/,
);

// --- 组织待办：只取 kind === 'todo'，未完成在前，新发布的在上 ---
{
  const todos = organizationTodos([
    item(1, { kind: 'todo', scheduledAt: null, completed: true }),
    item(2, { kind: 'todo', scheduledAt: null, completed: false }),
    item(3),
    item(4, { kind: 'todo', scheduledAt: null, completed: false }),
  ]);
  assert.deepEqual(todos.map(todo => todo.id), [4, 2, 1]);
  assert.equal(todos[0].organizationName, '甲部门');
  assert.equal('start_at' in todos[0], false, '组织待办不应伪装成个人 TodoItem');
}

assert.equal(ORGANIZATION_CONTENT_PAGE_SIZE, 100);
assert.equal(ORGANIZATION_CONTENT_MAX_PAGES, 6);

console.log('organization content loading tests passed');
