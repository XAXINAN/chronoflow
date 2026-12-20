import assert from 'node:assert/strict';
import {
  buildTaskBarPayload,
  summarizeTaskBarPayload,
  taskBarGroupFor,
  taskBarSegmentWidths,
} from '../src/features/taskbar/model.ts';

const now = new Date('2026-12-11T10:00:00+08:00').getTime();
const events = [
  { id: 1, user_id: 1, title: '马上开会', start_at: '2026-12-11T11:00:00+08:00', skipped_dates: [] },
  { id: 2, user_id: 1, title: '过期日程', start_at: '2026-12-11T09:00:00+08:00', skipped_dates: [] },
];
const todos = [
  { id: 3, user_id: 1, title: '后天交报告', completed: false, due_at: '2026-12-13T09:00:00+08:00' },
  { id: 4, user_id: 1, title: '没有截止时间', completed: false, due_at: null },
  { id: 5, user_id: 1, title: '已经完成', completed: true, due_at: '2026-12-12T09:00:00+08:00' },
];
const payload = buildTaskBarPayload({ events, todos, now, timeZone: 'Asia/Shanghai' });
assert.deepEqual(payload.items.map(item => item.key), [
  'personal-event:1',
  'personal-todo:3',
]);
// 没有截止时间的待办不进任务条（用户 2026-12-11 决策：任务条只显示五色内的事）。
assert.equal(payload.items.some(item => item.key === 'personal-todo:4'), false);
// 已开始的个人日程都不进任务条，避免过期后一直残留在五色条里。
assert.equal(payload.items.some(item => item.key === 'personal-event:2'), false);
assert.equal(payload.items.every(item => typeof item.at === 'string'), true);

assert.equal(taskBarGroupFor('2026-12-11T11:00:00+08:00', now), 'urgent');
assert.equal(taskBarGroupFor('2026-12-12T09:00:00+08:00', now), 'urgent');
assert.equal(taskBarGroupFor('2026-12-13T09:00:00+08:00', now), 'soon');
assert.equal(taskBarGroupFor('2026-12-18T14:00:00+08:00', now), 'planned');
assert.equal(taskBarGroupFor(null, now), 'unscheduled');

assert.deepEqual(
  summarizeTaskBarPayload(payload.items, new Set(['personal-todo:3']), now),
  { total: 1, personal: 1, overdue: 0 },
);

const narrow = taskBarSegmentWidths([20, 1], 100, 10);
assert.ok(Math.abs(narrow.reduce((sum, width) => sum + width, 0) - 100) < 0.001);
assert.ok(narrow[1] >= 9.999);
assert.ok(narrow[0] > narrow[1]);
assert.deepEqual(taskBarSegmentWidths([0, 5], 50, 10), [50]);

// 逾期待办不能被静默丢弃：个人待办都继续进入任务条，并按「紧急」分组（原生端标注「已逾期」）。
const overduePayload = buildTaskBarPayload({
  events: [],
  todos: [{ id: 10, user_id: 1, title: '已经过期', completed: false, due_at: '2026-12-11T09:00:00+08:00' }],
  now,
  timeZone: 'Asia/Shanghai',
});
assert.deepEqual(overduePayload.items.map(item => item.key), ['personal-todo:10']);
assert.deepEqual(
  summarizeTaskBarPayload(overduePayload.items, new Set(['personal-todo:10']), now),
  { total: 0, personal: 0, overdue: 0 },
);
assert.equal(taskBarGroupFor('2026-12-11T09:00:00+08:00', now), 'urgent');
console.log('taskbar model tests passed');
