// 页面转场的**位置数学**测试（第 74 项）。
//
// transition.test.mjs 只覆盖导航方向；这里锁定组件实际使用的几何：
//  - 静止位置必须为 0（历史上 forward 静止位置等于屏宽，页面被推出屏幕）
//  - forward：当前页 0 → +width，底板页 0 → -peek
//  - back：目标页 -peek → 0，旧页 0 → +width
//  - 快照必须来自上一次提交，不能把新页面当旧页面
import assert from 'node:assert/strict';
import {
  TRANSITION_DURATION,
  TRANSITION_PEEK_RATIO,
  restingTranslateX,
  snapshotForTransition,
  transitionGeometry,
} from '../src/shared/domain/transition.ts';

const width = 390;
const peek = width * TRANSITION_PEEK_RATIO;

assert.equal(TRANSITION_DURATION, 280);
assert.ok(Math.abs(TRANSITION_PEEK_RATIO - 1 / 3) < 1e-12);

// 静止位置：两种方向都必须是 0，否则静态层会把页面推出屏幕。
assert.equal(restingTranslateX('forward', width), 0);
assert.equal(restingTranslateX('back', width), 0);

// forward：开始帧（progress=1）新页面在右侧屏外；结束时到位。
const forwardStart = transitionGeometry('forward', 1, width);
assert.equal(forwardStart.currentTranslateX, width);
assert.equal(forwardStart.previousTranslateX, 0);
assert.ok(Math.abs(forwardStart.previousDim - 0.06) < 1e-9);
const forwardEnd = transitionGeometry('forward', 0, width);
assert.equal(forwardEnd.currentTranslateX, 0);
assert.equal(forwardEnd.previousTranslateX, -peek);
assert.equal(forwardEnd.previousDim, 0);

// back：开始帧目标页在左侧 peek 处，旧页在 0；结束时目标页归位，旧页滑出到屏宽。
const backStart = transitionGeometry('back', 1, width);
assert.equal(backStart.currentTranslateX, -peek);
assert.equal(backStart.previousTranslateX, 0);
assert.equal(backStart.previousDim, 0);
const backEnd = transitionGeometry('back', 0, width);
assert.equal(backEnd.currentTranslateX, 0);
assert.equal(backEnd.previousTranslateX, width);
assert.ok(Math.abs(backEnd.previousDim - 0.06) < 1e-9);

// 动画推进（progress 1 → 0）时：forward 当前页单调靠近 0，back 当前页单调靠近 0 且从负值开始。
let previousForward = transitionGeometry('forward', 1, width).currentTranslateX;
let previousBack = transitionGeometry('back', 1, width).currentTranslateX;
for (let step = 1; step <= 10; step += 1) {
  const p = 1 - step / 10;
  const forward = transitionGeometry('forward', p, width);
  const back = transitionGeometry('back', p, width);
  assert.ok(forward.currentTranslateX <= previousForward, 'forward 位移应单调减小到 0');
  assert.ok(back.currentTranslateX >= previousBack, 'back 位移应单调增加到 0');
  assert.ok(Math.abs(forward.currentTranslateX) <= width + 1e-9);
  assert.ok(back.currentTranslateX >= -peek - 1e-9);
  previousForward = forward.currentTranslateX;
  previousBack = back.currentTranslateX;
}
assert.equal(previousForward, 0);
assert.equal(previousBack, 0);

// 边界输入不应产生 NaN：屏宽缺失/负数、进度越界都会被夹紧。
assert.equal(transitionGeometry('forward', 0, Number.NaN).currentTranslateX, 0);
assert.equal(transitionGeometry('forward', -5, width).currentTranslateX, 0);
assert.equal(transitionGeometry('forward', 5, width).currentTranslateX, width);
assert.equal(transitionGeometry('forward', 0.5, -100).currentTranslateX, 0);

// 快照规则：提交帧必须与旧 key 同时保存；若 key 已更新，则拒绝快照而不是拿错页面。
const committed = { key: 'calendar', node: 'calendar-node' };
assert.deepEqual(snapshotForTransition(committed, 'stats'), committed);
assert.equal(snapshotForTransition({ key: 'stats', node: 'stats-node' }, 'stats'), null);

// 模拟一次转场：提交 A → 渲染 B（快照必须是 A）→ 提交 B → 渲染 C（快照必须是 B）。
let committedFrame = { key: 'A', node: 'page-A' };
assert.deepEqual(snapshotForTransition(committedFrame, 'B'), { key: 'A', node: 'page-A' });
committedFrame = { key: 'B', node: 'page-B' };
assert.deepEqual(snapshotForTransition(committedFrame, 'C'), { key: 'B', node: 'page-B' });
assert.equal(snapshotForTransition(committedFrame, 'B'), null, '同一页面不产生转场快照');

console.log('page transition geometry tests passed');
