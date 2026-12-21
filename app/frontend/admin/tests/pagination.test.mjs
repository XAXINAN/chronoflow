// 分页契约与乱序守卫测试：{total,items} 解析、page/size 查询参数、页码切换的旧响应丢弃。
import assert from 'node:assert/strict';
import { readPage, readList, pageQuery } from '../src/shared/domain/pagination.ts';
import { RequestGate } from '../src/shared/domain/requestGeneration.ts';

assert.deepEqual(readPage({ total: 3, items: [{ id: 1 }, { id: 2 }, { id: 3 }] }), {
  total: 3,
  items: [{ id: 1 }, { id: 2 }, { id: 3 }],
});
assert.deepEqual(readPage({ total: 0, items: [] }), { total: 0, items: [] });

// 旧契约（裸数组）或缺失字段必须被明确拒绝，而不是在渲染时崩溃。
assert.throws(() => readPage([{ id: 1 }]), /列表响应格式异常/);
assert.throws(() => readPage({ items: [] }), /列表响应格式异常/);
assert.throws(() => readPage({ total: 1 }), /列表响应格式异常/);
assert.throws(() => readPage({ total: '1', items: [] }), /列表响应格式异常/);
assert.throws(() => readPage({ total: -1, items: [] }), /列表响应格式异常/);
assert.throws(() => readPage(null), /列表响应格式异常/);

// 管理员接口一次性返回数组，使用 readList 校验。
assert.deepEqual(readList([{ id: 1 }, { id: 2 }]), [{ id: 1 }, { id: 2 }]);
assert.deepEqual(readList([]), []);
assert.throws(() => readList({ total: 1, items: [] }), /列表响应格式异常/);
assert.throws(() => readList(null), /列表响应格式异常/);

assert.equal(pageQuery(1, 50), 'page=1&size=50');
assert.equal(pageQuery(2, 50, { q: '杭州 一中' }), 'page=2&size=50&q=%E6%9D%AD%E5%B7%9E+%E4%B8%80%E4%B8%AD');
assert.equal(pageQuery(3, 100, { q: '  ', status: '' }), 'page=3&size=100');
assert.equal(pageQuery(1, 50, { status: 'pending' }), 'page=1&size=50&status=pending');

// 页码切换：第 1 页请求晚于第 2 页返回时，不得覆盖第 2 页。
const gate = new RequestGate();
const applied = [];
const applyPage = (ticket, ids) => { if (gate.isCurrent(ticket)) applied.push(...ids); };
const pageOne = gate.begin();
const pageTwo = gate.begin();
applyPage(pageTwo, [21, 22]);
applyPage(pageOne, [1, 2]);
assert.deepEqual(applied, [21, 22], 'stale page-one response must be ignored');

console.log('pagination contract tests passed');
