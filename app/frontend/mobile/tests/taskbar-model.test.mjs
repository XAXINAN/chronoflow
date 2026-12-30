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

const groupEvents = [
  { id: 21, group_name: '研发组', title: '群会议', start_at: '2026-12-11T11:30:00+08:00', end_at: '2026-12-11T12:00:00+08:00', occurrence_date: '2026-12-11', can_manage: false, in_audience: true, publisher_id: 9 },
  { id: 22, group_name: '研发组', title: '已过期群日程', start_at: '2026-12-11T08:00:00+08:00', end_at: '2026-12-11T09:00:00+08:00', occurrence_date: '2026-12-11', can_manage: false, in_audience: true, publisher_id: 9 },
  { id: 23, group_name: '研发组', title: '我发布的群日程', start_at: '2026-12-11T11:45:00+08:00', end_at: '2026-12-11T12:15:00+08:00', occurrence_date: '2026-12-11', can_manage: false, in_audience: false, publisher_id: 1 },
  { id: 24, group_name: '研发组', title: '仅管理者可见群日程', start_at: '2026-12-11T12:00:00+08:00', end_at: '2026-12-11T12:30:00+08:00', occurrence_date: '2026-12-11', can_manage: true, in_audience: false, publisher_id: 9 },
  { id: 25, group_name: '研发组', title: '不可见群日程', start_at: '2026-12-11T12:10:00+08:00', end_at: '2026-12-11T12:40:00+08:00', occurrence_date: '2026-12-11', can_manage: false, in_audience: false, publisher_id: 9 },
];
const groupTodos = [
  { id: 31, group_name: '研发组', title: '群待办', completed: false, due_at: '2026-12-12T09:00:00+08:00', can_manage: false, can_complete: true, in_audience: true, publisher_id: 9 },
  { id: 32, group_name: '研发组', title: '无截止群待办', completed: false, due_at: null, can_manage: false, can_complete: true, in_audience: true, publisher_id: 9 },
  { id: 33, group_name: '研发组', title: '已完成群待办', completed: true, due_at: '2026-12-12T10:00:00+08:00', can_manage: false, can_complete: true, in_audience: true, publisher_id: 9 },
  { id: 34, group_name: ' 仅查看小组  ', title: '仅查看群待办', completed: false, due_at: '2026-12-11T12:30:00+08:00', can_manage: false, can_complete: false, in_audience: true, publisher_id: 9 },
  { id: 35, group_name: '研发组', title: '我发布的群待办', completed: false, due_at: '2026-12-11T12:00:00+08:00', can_manage: false, can_complete: false, in_audience: false, publisher_id: 1 },
  { id: 36, group_name: '研发组', title: '仅管理者可见群待办', completed: false, due_at: '2026-12-11T13:00:00+08:00', can_manage: true, can_complete: false, in_audience: false, publisher_id: 9 },
  { id: 37, group_name: '研发组', title: '不可见群待办', completed: false, due_at: '2026-12-11T13:10:00+08:00', can_manage: false, can_complete: false, in_audience: false, publisher_id: 9 },
];
const groupPayload = buildTaskBarPayload({
  events: [],
  todos: [],
  groupEvents,
  groupTodos,
  currentUserId: 1,
  now,
  timeZone: 'Asia/Shanghai',
});
assert.deepEqual(groupPayload.items.map(item => item.key), [
  'group-event:21:2026-12-11',
  'group-event:23:2026-12-11',
  'group-event:24:2026-12-11',
  'group-todo:35',
  'group-todo:34',
  'group-todo:36',
  'group-todo:31',
]);
assert.equal(groupPayload.items.every(item => item.source === 'group'), true);
assert.equal(groupPayload.items.find(item => item.key === 'group-event:21:2026-12-11')?.groupName, '研发组');
assert.equal(groupPayload.items.find(item => item.key === 'group-todo:34')?.groupName, '仅查看小组');
assert.equal(groupPayload.items.find(item => item.key === 'group-todo:31')?.canComplete, true);
assert.equal(groupPayload.items.find(item => item.key === 'group-todo:34')?.canComplete, false);
assert.equal(groupPayload.items.find(item => item.key === 'group-todo:35')?.canComplete, false);
assert.equal(groupPayload.items.find(item => item.key === 'group-event:21:2026-12-11')?.canComplete, false);
assert.equal(groupPayload.items.some(item => item.key === 'group-event:22:2026-12-11'), false);
assert.equal(groupPayload.items.some(item => item.key === 'group-event:25:2026-12-11'), false);
assert.equal(groupPayload.items.some(item => item.key === 'group-todo:32'), false);
assert.equal(groupPayload.items.some(item => item.key === 'group-todo:33'), false);
assert.equal(groupPayload.items.some(item => item.key === 'group-todo:37'), false);
assert.equal(groupPayload.items.find(item => item.key === 'group-event:23:2026-12-11')?.at, '2026-12-11T03:45:00.000Z');
assert.equal(groupPayload.items.find(item => item.key === 'group-event:24:2026-12-11')?.at, '2026-12-11T04:00:00.000Z');
assert.equal(groupPayload.items.find(item => item.key === 'group-todo:35')?.at, '2026-12-11T04:00:00.000Z');
assert.deepEqual(
  summarizeTaskBarPayload(groupPayload.items, new Set(), now),
  { total: 7, personal: 0, overdue: 0 },
);
assert.deepEqual(
  summarizeTaskBarPayload(groupPayload.items, new Set(['group-todo:31']), now),
  { total: 6, personal: 0, overdue: 0 },
);

const recurringGroupPayload = buildTaskBarPayload({
  events: [],
  todos: [],
  groupEvents: [
    { id: 41, group_name: '研发组', title: '每日站会', start_at: '2026-12-10T11:30:00+08:00', end_at: '2026-12-10T12:00:00+08:00', occurrence_date: '2026-12-10', in_audience: true, publisher_id: 9 },
    { id: 41, group_name: '研发组', title: '每日站会', start_at: '2026-12-12T11:30:00+08:00', end_at: '2026-12-12T12:00:00+08:00', occurrence_date: '2026-12-12', in_audience: true, publisher_id: 9 },
    { id: 41, group_name: '研发组', title: '每日站会', start_at: '2026-12-11T11:30:00+08:00', end_at: '2026-12-11T12:00:00+08:00', occurrence_date: '2026-12-11', in_audience: true, publisher_id: 9 },
  ],
  currentUserId: 1,
  now,
  timeZone: 'Asia/Shanghai',
});
assert.deepEqual(recurringGroupPayload.items.map(item => item.key), ['group-event:41:2026-12-11']);

const mixedPayload = buildTaskBarPayload({
  events,
  todos,
  groupEvents,
  groupTodos,
  currentUserId: 1,
  now,
  timeZone: 'Asia/Shanghai',
});
assert.deepEqual(
  summarizeTaskBarPayload(mixedPayload.items, new Set(), now),
  { total: 9, personal: 2, overdue: 0 },
);

// 中午 12:00 必须保留为绝对时间 04:00Z（Asia/Shanghai），不能落到 00:00；
// 原生端 formatWhen 用 HOUR_OF_DAY 展示 24 小时制「今天 12:00」。
const noonPayload = buildTaskBarPayload({
  events: [],
  todos: [],
  groupEvents: [
    { id: 51, group_name: '研发组', title: '午间例会', start_at: '2026-12-11T12:00:00+08:00', end_at: '2026-12-11T12:30:00+08:00', occurrence_date: '2026-12-11', can_manage: true, in_audience: false, publisher_id: 1 },
  ],
  groupTodos: [
    { id: 52, group_name: '研发组', title: '中午交材料', completed: false, due_at: '2026-12-11T12:00:00+08:00', can_manage: true, can_complete: false, in_audience: false, publisher_id: 1 },
  ],
  currentUserId: 1,
  now,
  timeZone: 'Asia/Shanghai',
});
assert.deepEqual(noonPayload.items.map(item => [item.key, item.at]), [
  ['group-event:51:2026-12-11', '2026-12-11T04:00:00.000Z'],
  ['group-todo:52', '2026-12-11T04:00:00.000Z'],
]);
assert.equal(noonPayload.timeZone, 'Asia/Shanghai');
console.log('taskbar model tests passed');
