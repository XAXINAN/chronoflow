// 请求代次守卫测试：控制器用它丢弃乱序响应，避免旧列表/详情覆盖新状态。
import assert from 'node:assert/strict';
import { RequestGate, appendUnique } from '../src/shared/domain/requestGeneration.ts';

const gate = new RequestGate();
const first = gate.begin();
assert.equal(gate.isCurrent(first), true, 'first request is current before a newer one starts');

const second = gate.begin();
assert.equal(gate.isCurrent(first), false, 'older request becomes stale');
assert.equal(gate.isCurrent(second), true);

// 切换上下文/卸载时使在途请求全部失效。
gate.invalidate();
assert.equal(gate.isCurrent(second), false, 'invalidate makes in-flight requests stale');
const third = gate.begin();
assert.equal(gate.isCurrent(third), true, 'a new request after invalidate is current');

// 分页追加去重：重复点击或边界重叠时不能出现重复行。
const previous = [{ id: 3 }, { id: 2 }];
const page = [{ id: 2 }, { id: 1 }];
assert.deepEqual(appendUnique(previous, page, item => item.id).map(item => item.id), [3, 2, 1]);
assert.equal(appendUnique(previous, [], item => item.id), previous, 'empty page keeps the same array');
assert.deepEqual(appendUnique([], [{ id: 9 }], item => item.id), [{ id: 9 }]);

console.log('request generation tests passed');
