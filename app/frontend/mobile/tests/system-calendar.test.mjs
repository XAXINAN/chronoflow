// 系统日历专用本地日历「时纪流」的纯函数规则：字段转换、点时间、指纹、-30~+180、800 截断。
import assert from 'node:assert/strict';
import {
  SYSTEM_CALENDAR_BACKFILL_DAYS_BACK,
  SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD,
  SYSTEM_CALENDAR_CALENDAR_NAME,
  SYSTEM_CALENDAR_DURATION_MS,
  SYSTEM_CALENDAR_MAX_EVENTS,
  SYSTEM_CALENDAR_TIMEZONE,
  buildSystemCalendarEvent,
  planEventOccurrences,
  planSystemCalendarSync,
  systemCalendarBackfillWindow,
  systemCalendarEventOccurrences,
  systemCalendarFingerprint,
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

// 常量：专用日历名、-30~+180 天、点时间、800 上限。
assert.equal(SYSTEM_CALENDAR_CALENDAR_NAME, '时纪流');
assert.equal(SYSTEM_CALENDAR_BACKFILL_DAYS_BACK, 30);
assert.equal(SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD, 180);
assert.equal(SYSTEM_CALENDAR_MAX_EVENTS, 800);
assert.equal(SYSTEM_CALENDAR_DURATION_MS, 0);

// 日程转原生模块字段：点时间（起止相同）、非全天、地点/备注原样带过去。
const payload = buildSystemCalendarEvent(event());
assert.equal(payload.eventId, 42);
assert.equal(payload.title, '项目例会');
assert.equal(payload.startMillis, Date.parse('2026-11-09T10:00:00+08:00'));
assert.equal(payload.endMillis, payload.startMillis);
assert.equal(payload.allDay, false);
assert.equal(payload.timezone, SYSTEM_CALENDAR_TIMEZONE);
assert.equal(payload.description, '带上周报');
assert.equal(payload.locationName, '教学楼 A');
assert.equal(payload.locationAddress, '××路 1 号');
assert.throws(() => buildSystemCalendarEvent(event({ start_at: 'not-a-date' })));

// 内容指纹：标题/时间/地点/备注任一变化都改变指纹。
const base = event();
assert.equal(systemCalendarFingerprint(base, 1000), systemCalendarFingerprint(base, 1000));
assert.notEqual(systemCalendarFingerprint(base, 1000), systemCalendarFingerprint({ ...base, title: '改名' }, 1000));
assert.notEqual(systemCalendarFingerprint(base, 1000), systemCalendarFingerprint(base, 1001));
assert.notEqual(systemCalendarFingerprint(base, 1000), systemCalendarFingerprint({ ...base, notes: '新备注' }, 1000));
assert.notEqual(systemCalendarFingerprint(base, 1000), systemCalendarFingerprint({ ...base, place_name: '新地点' }, 1000));

// 重复日程按应用规则展开 + 跳过日期排除；结果都是点时间。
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
assert.ok(occurrences.every(item => item.endMillis === item.startMillis));
assert.deepEqual(systemCalendarEventOccurrences(event(), new Date(2027, 0, 1), new Date(2027, 1, 1)), []);

// 单条日程的对账条目：发生 key 为 eventId@startMillis，并带内容指纹。
const planned = planEventOccurrences(monthly, new Date(2026, 0, 1), new Date(2026, 4, 1));
assert.equal(planned[0].key, `42@${planned[0].startMillis}`);
assert.ok(planned.every(entry => typeof entry.fingerprint === 'string' && entry.fingerprint.length > 0));

// 回填窗口：往前 30 天零点到往后 180 天结束。
const now = new Date(2026, 10, 9, 10, 0, 0);
const window = systemCalendarBackfillWindow(now);
assert.equal(window.start.getFullYear(), 2026);
assert.equal(window.start.getMonth(), 9);
assert.equal(window.start.getDate(), 10);
assert.equal(window.start.getHours(), 0);
assert.equal(window.end.getFullYear(), 2027);
assert.equal(window.end.getMonth(), 4);
assert.equal(window.end.getDate(), 8);
assert.equal(window.end.getHours(), 23);

// 全量计划：未超 800 不截断；超 800 截断并置 truncated。
const daily = (id, title) => event({
  id,
  title,
  start_at: new Date(2026, 9, 10, 9).toISOString(),
  recurrence: { interval: 1, unit: 'day', end_type: 'never' },
});
const under = planSystemCalendarSync([daily(1, 'a'), daily(2, 'b')], window.start, window.end);
assert.equal(under.truncated, false);
assert.ok(under.entries.length > 0 && under.entries.length < SYSTEM_CALENDAR_MAX_EVENTS);

const over = planSystemCalendarSync([daily(1, 'a'), daily(2, 'b'), daily(3, 'c'), daily(4, 'd'), daily(5, 'e')], window.start, window.end);
assert.equal(over.truncated, true);
assert.equal(over.entries.length, SYSTEM_CALENDAR_MAX_EVENTS);

console.log('system calendar tests passed');
