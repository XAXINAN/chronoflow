// 系统日历单向导出的纯函数规则：字段转换、RRULE、待办全天与回填窗口。
import assert from 'node:assert/strict';
import {
  SYSTEM_CALENDAR_BACKFILL_DAYS_BACK,
  SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD,
  SYSTEM_CALENDAR_DURATION_MS,
  SYSTEM_CALENDAR_TASK_DEFAULT_END_MS,
  SYSTEM_CALENDAR_TIMEZONE,
  buildSystemCalendarEvent,
  buildSystemCalendarTask,
  isSystemCalendarEventInBackfillRange,
  isSystemCalendarTaskInBackfillRange,
  recurrenceToRrule,
  systemCalendarBackfillWindow,
  systemCalendarEventOccurrences,
} from '../src/features/calendar/systemCalendarPlan.ts';

const event = (overrides = {}) => ({
  id: 42,
  user_id: 1,
  title: '项目例会',
  start_at: '2026-11-09T10:00:00+08:00',
  notes: '带上周报',
  place_name: '教学楼 A',
  address: '××路 1 号',
  recurrence: null,
  skipped_dates: [],
  ...overrides,
});

const todo = (overrides = {}) => ({
  id: 7,
  user_id: 1,
  title: '交实验报告',
  completed: false,
  due_at: '2026-11-12T18:00:00+08:00',
  place_name: '实验楼',
  ...overrides,
});

// 日程转原生模块字段：默认 60 分钟、非全天、地点/备注原样带过去。
const payload = buildSystemCalendarEvent(event());
assert.equal(payload.eventId, 42);
assert.equal(payload.title, '项目例会');
assert.equal(payload.startMillis, Date.parse('2026-11-09T10:00:00+08:00'));
assert.equal(payload.endMillis, payload.startMillis);
assert.equal(SYSTEM_CALENDAR_DURATION_MS, 0);
assert.equal(payload.allDay, false);
assert.equal(payload.timezone, SYSTEM_CALENDAR_TIMEZONE);
assert.equal(payload.rrule, '');
assert.equal(payload.description, '带上周报');
assert.equal(payload.locationName, '教学楼 A');
assert.equal(payload.locationAddress, '××路 1 号');
assert.throws(() => buildSystemCalendarEvent(event({ start_at: 'not-a-date' })));

// 重复规则转 RFC 5545 RRULE（整条系列导出，而不是展开成几十条）。
assert.equal(
  recurrenceToRrule({ interval: 2, unit: 'day', end_type: 'count', end_value: 10 }),
  'FREQ=DAILY;INTERVAL=2;COUNT=10',
);
assert.equal(
  recurrenceToRrule({ interval: 1, unit: 'week', end_type: 'date', end_value: '2026-12-31' }),
  'FREQ=WEEKLY;UNTIL=20261231',
);
assert.equal(
  recurrenceToRrule({ interval: 1, unit: 'month', end_type: 'never' }),
  'FREQ=MONTHLY',
);
assert.equal(
  buildSystemCalendarEvent(event({
    recurrence: { interval: 3, unit: 'year', end_type: 'count', end_value: 4 },
  })).rrule,
  'FREQ=YEARLY;INTERVAL=3;COUNT=4',
);

// 系统日历使用应用自己的月底和跳过规则，而不是直接使用 RRULE。
const monthly = event({
  start_at: new Date(2026, 0, 31, 10).toISOString(),
  recurrence: { interval: 1, unit: 'month', end_type: 'count', end_value: 4 },
  skipped_dates: ['2026-03-31'],
});
const occurrences = systemCalendarEventOccurrences(monthly, new Date(2026, 0, 1), new Date(2026, 4, 1));
assert.deepEqual(occurrences.map(item => {
  const date = new Date(item.startMillis);
  return [date.getMonth() + 1, date.getDate()];
}), [[1, 31], [2, 28], [4, 30]]);
assert.ok(occurrences.every(item => item.rrule === ''));
assert.deepEqual(systemCalendarEventOccurrences(event(), new Date(2027, 0, 1), new Date(2027, 1, 1)), []);

// 有截止时间的未完成待办按截止日整天导出。
const dueTask = buildSystemCalendarTask(todo());
assert.equal(dueTask?.eventId, -7);
assert.equal(dueTask?.allDay, true);
assert.equal(dueTask?.startMillis, Date.UTC(2026, 10, 12));
assert.equal(dueTask?.endMillis - dueTask.startMillis, 24 * 60 * 60_000);
assert.ok(dueTask?.description.includes('来自时纪流 · 待办（截止 2026-11-12 18:00）'));
assert.equal(dueTask?.locationName, '实验楼');

// 没有截止时间的待办从今天开始、持续显示一年。
const ongoingNow = new Date('2026-11-18T09:30:00+08:00');
const ongoing = buildSystemCalendarTask(todo({ due_at: null }), ongoingNow);
assert.equal(ongoing?.startMillis, Date.UTC(2026, 10, 18));
assert.equal(ongoing?.endMillis - ongoing.startMillis, SYSTEM_CALENDAR_TASK_DEFAULT_END_MS);
assert.ok(ongoing?.description.includes('未设置截止时间，从今天起持续显示'));

// 已完成、坏日期的待办不导出。
assert.equal(buildSystemCalendarTask(todo({ completed: true })), null);
assert.equal(buildSystemCalendarTask(todo({ due_at: 'not-a-date' })), null);

// 回填窗口：往前 30 天零点到往后 365 天结束。
assert.equal(SYSTEM_CALENDAR_BACKFILL_DAYS_BACK, 30);
assert.equal(SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD, 365);
const now = new Date(2026, 10, 9, 10, 0, 0);
const window = systemCalendarBackfillWindow(now);
assert.equal(window.start.getFullYear(), 2026);
assert.equal(window.start.getMonth(), 9);
assert.equal(window.start.getDate(), 10);
assert.equal(window.start.getHours(), 0);
assert.equal(window.end.getFullYear(), 2027);
assert.equal(window.end.getMonth(), 10);
assert.equal(window.end.getDate(), 9);
assert.equal(window.end.getHours(), 23);

// 回填范围内的日程：单次按开始时间过滤；重复日程只要窗口内有发生就导出；组织日程不写入。
assert.equal(isSystemCalendarEventInBackfillRange(event({ start_at: new Date(2026, 10, 9, 10).toISOString() }), window.start, window.end), true);
assert.equal(isSystemCalendarEventInBackfillRange(event({ start_at: new Date(2024, 0, 1, 10).toISOString() }), window.start, window.end), false);
assert.equal(isSystemCalendarEventInBackfillRange(event({ organization_name: '某组织' }), window.start, window.end), false);
const longRecurring = event({
  start_at: new Date(2026, 0, 1, 10).toISOString(),
  recurrence: { interval: 1, unit: 'day', end_type: 'count', end_value: 10000 },
});
assert.equal(isSystemCalendarEventInBackfillRange(longRecurring, window.start, window.end), true);
const endedRecurring = event({
  start_at: new Date(2026, 0, 1, 10).toISOString(),
  recurrence: { interval: 1, unit: 'week', end_type: 'date', end_value: '2026-09-01' },
});
assert.equal(isSystemCalendarEventInBackfillRange(endedRecurring, window.start, window.end), false);

// 回填范围内的待办：有截止时间看窗口，没有截止时间始终包含，已完成不包含。
assert.equal(isSystemCalendarTaskInBackfillRange(todo({ due_at: new Date(2026, 10, 12, 18).toISOString() }), window.start, window.end), true);
assert.equal(isSystemCalendarTaskInBackfillRange(todo({ due_at: new Date(2028, 0, 1, 9).toISOString() }), window.start, window.end), false);
assert.equal(isSystemCalendarTaskInBackfillRange(todo({ due_at: null }), window.start, window.end), true);
assert.equal(isSystemCalendarTaskInBackfillRange(todo({ due_at: null, completed: true }), window.start, window.end), false);

console.log('system calendar tests passed');
