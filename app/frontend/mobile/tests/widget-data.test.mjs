// 桌面组件快照的纯函数规则：未来 7 天日程、待办排序、乐观勾选与 iOS pending 合并。
import assert from 'node:assert/strict';
import {
  WIDGET_MAX_TODOS,
  buildWidgetData,
  completeTodoInWidget,
  latestPendingSync,
  mergePendingSync,
  parseAndroidWidgetPendingActions,
  pendingActionsForAccount,
  todayWidgetEvents,
  upcomingWidgetEvents,
} from '../src/features/widget/widgetData.ts';
import { addDays, dateKey } from '../src/features/calendar/schedule.ts';

const now = new Date(2026, 11, 12, 8, 0, 0);
const event = (overrides) => ({
  id: 1,
  user_id: 1,
  title: '会议',
  start_at: new Date(2026, 11, 12, 9, 0, 0).toISOString(),
  place_name: null,
  recurrence: null,
  skipped_dates: [],
  ...overrides,
});
const todo = (overrides) => ({
  id: 1,
  user_id: 1,
  title: '待办',
  completed: false,
  due_at: null,
  ...overrides,
});

// 今天的单次日程进入快照；7 天以外的日程不进入。
const today = event({ id: 1, title: '今天的会' });
const farAway = event({
  id: 2,
  title: '太远的会',
  start_at: addDays(now, 10).toISOString(),
});
const data = buildWidgetData([today, farAway], [], now, 7);
assert.equal(data.events.length, 1);
assert.equal(data.events[0].title, '今天的会');
assert.equal(data.activeTab, 'events');
assert.equal(todayWidgetEvents(data, now).length, 1);
assert.equal(upcomingWidgetEvents(data, now).length, 0);

// 重复日程 + 跳过日期：未来 7 天内出现，但跳过的那天不出现。
const recurring = event({
  id: 3,
  title: '每日站会',
  recurrence: { interval: 1, unit: 'day', end_type: 'count', end_value: 10 },
  skipped_dates: [dateKey(addDays(now, 1))],
});
const recurringData = buildWidgetData([recurring], [], now, 7);
const recurringDays = recurringData.events.map(item => dateKey(new Date(item.at)));
assert.equal(recurringDays.includes(dateKey(now)), true);
assert.equal(recurringDays.includes(dateKey(addDays(now, 1))), false);
assert.equal(recurringDays.includes(dateKey(addDays(now, 2))), true);
assert.equal(recurringData.events.length, 6);

// 待办：排除已完成；按截止时间升序，无截止时间最后；最多 WIDGET_MAX_TODOS 条。
const todos = [
  todo({ id: 1, title: '无期限' }),
  todo({ id: 2, title: '明天', due_at: addDays(now, 1).toISOString() }),
  todo({ id: 3, title: '今天', due_at: now.toISOString() }),
  todo({ id: 4, title: '已完成', completed: true }),
  ...Array.from({ length: 10 }, (_, index) => todo({
    id: 10 + index,
    title: `补充 ${index}`,
    due_at: addDays(now, 2 + index).toISOString(),
  })),
];
const todoData = buildWidgetData([], todos, now, 7);
assert.deepEqual(todoData.todos.slice(0, 3).map(item => item.title), ['今天', '明天', '补充 0']);
assert.equal(todoData.todos.length, WIDGET_MAX_TODOS);
assert.equal(todoData.todos.some(item => item.title === '已完成'), false);
const noDueLast = buildWidgetData([], [
  todo({ id: 9, title: '无期限' }),
  todo({ id: 8, title: '有期限', due_at: addDays(now, 1).toISOString() }),
], now, 7);
assert.deepEqual(noDueLast.todos.map(item => item.title), ['有期限', '无期限']);

// 乐观勾选：立即移除并记录 pending；重复点击不重复入队。
const completed = completeTodoInWidget(todoData, todoData.todos[0].id, 7);
assert.equal(completed.todos.some(item => item.id === todoData.todos[0].id), false);
assert.deepEqual(completed.pendingSync, [{ id: todoData.todos[0].id, accountId: 7 }]);
assert.equal(completed.activeTab, 'events');
assert.deepEqual(completeTodoInWidget(completed, todoData.todos[0].id, 7).pendingSync, completed.pendingSync);
// 账号不匹配时忽略。
assert.deepEqual(completeTodoInWidget(todoData, todoData.todos[0].id, 8).pendingSync, []);

// iOS 时间线：采用时间不晚于 now 的最新条目，过去/未来条目不混入。
const pendingA = [{ id: 11, accountId: 7 }];
const pendingB = [{ id: 12, accountId: 7 }];
const timeline = [
  { date: new Date(now.getTime() - 60_000), props: { pendingSync: pendingA } },
  { date: new Date(now.getTime() + 60_000), props: { pendingSync: pendingB } },
  { date: new Date(now.getTime() - 30_000), props: { pendingSync: [...pendingA, { id: 11, accountId: 7 }] } },
];
assert.deepEqual(latestPendingSync(timeline, now), pendingA);

// 发布快照时合并旧 pending，避免 App 刷新覆盖组件里刚点的勾选。
assert.deepEqual(mergePendingSync(pendingA, [...pendingA, ...pendingB]),
  [{ id: 11, accountId: 7 }, { id: 12, accountId: 7 }]);
// Android 原生待同步队列：兼容旧版纯数字与新版 {id, accountId}，并按当前账号过滤。
const parsedActions = parseAndroidWidgetPendingActions(JSON.stringify([
  5,
  { id: 6, accountId: 7 },
  { id: 8, accountId: 9 },
  { id: 6, accountId: 7 },
  { id: -1, accountId: 7 },
  null,
]));
assert.deepEqual(parsedActions, [
  { id: 5, accountId: null },
  { id: 6, accountId: 7 },
  { id: 8, accountId: 9 },
]);
assert.deepEqual(
  pendingActionsForAccount(parsedActions, 7).map(item => item.id),
  [5, 6],
);
assert.deepEqual(
  pendingActionsForAccount(parsedActions, 9).map(item => item.id),
  [5, 8],
);
assert.deepEqual(parseAndroidWidgetPendingActions('not-json'), []);
console.log('widget data tests passed');

