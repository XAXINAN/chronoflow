// 直接测试 TS 源码，不依赖构建产物路径（原实现依赖 process.argv[2]，node --test 下必挂）。
// 通过 node 的 TypeScript 类型擦除加载 .ts；--experimental-strip-types 在 Node 22+ 可用。
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'src', 'features');

const { occurrenceAt, nextOccurrence, isOccurrence, positiveIntegerInput, eventTimeLabel, eventTimeRangeError } = await import(pathToFileURL(path.join(src, 'calendar', 'schedule.ts')).href);
const { reminderCandidates } = await import(pathToFileURL(path.join(src, 'calendar', 'reminders.ts')).href);
const { getScheduleUrgencyStats } = await import(pathToFileURL(path.join(src, 'statistics', 'statistics.ts')).href);

const rule = { interval: 1, unit: 'month', end_type: 'count', end_value: 4 };
const first = new Date(2026, 0, 31, 12);

assert.equal(positiveIntegerInput(' 10000 ', 10000), 10000);
for (const value of ['', '0', '-1', '1.5', '1e2', '10001', '999999999999999999999']) {
  assert.equal(positiveIntegerInput(value, 10000), null);
}
assert.equal(positiveIntegerInput('525600', 525600), 525600);
assert.equal(positiveIntegerInput('525601', 525600), null);

// 日程时间模型：仅开始/仅结束分别标注，双端显示完整时间范围。
const morning = new Date(2026, 11, 3, 9, 30);
const evening = new Date(2026, 11, 3, 18, 0);
const noon = new Date(2026, 11, 3, 12, 0);
const midnight = new Date(2026, 11, 3, 0, 0);
assert.equal(eventTimeLabel({ start_at: morning.toISOString(), end_at: null }), '开始于 09:30');
assert.equal(eventTimeLabel({ start_at: null, end_at: evening.toISOString() }), '结束于 18:00');
assert.equal(eventTimeLabel({ start_at: morning.toISOString(), end_at: evening.toISOString() }), '09:30–18:00');
assert.equal(eventTimeLabel({ start_at: noon.toISOString(), end_at: null }), '开始于 12:00');
assert.equal(eventTimeLabel({ start_at: midnight.toISOString(), end_at: null }), '开始于 00:00');
assert.equal(eventTimeRangeError('', ''), 'missing');
assert.equal(eventTimeRangeError('2026-12-30T09:00', ''), null);
assert.equal(eventTimeRangeError('', '2026-12-30T18:00'), null);
assert.equal(eventTimeRangeError('2026-12-30T09:00', '2026-12-30T09:00'), null);
assert.equal(eventTimeRangeError('2026-12-30T18:00', '2026-12-30T09:00'), 'reversed');
assert.equal(eventTimeRangeError('2026-02-30T09:00', ''), 'invalidStart');
assert.equal(eventTimeRangeError('', '2026-02-30T09:00'), 'invalidEnd');

// 月末 clamp：1/31 → 2/28 → 3/31，且不产生漂移。
assert.equal(occurrenceAt(first, rule, 1).getDate(), 28);
assert.equal(occurrenceAt(first, rule, 2).getDate(), 31);

const event = { id: 1, user_id: 1, title: 'x', start_at: first.toISOString(), recurrence: rule, skipped_dates: ['2026-02-28'] };
assert.equal(isOccurrence(event, new Date(2026, 1, 28)), false);
assert.equal(nextOccurrence(event, new Date(2026, 1, 1)).getMonth(), 2);
assert.equal(getScheduleUrgencyStats([event], new Date(2026, 1, 1).getTime()).total, 1);

// 非法间隔应当无效。
assert.equal(nextOccurrence({ ...event, recurrence: { ...rule, interval: 0 } }, first), null);

// 闰年 2/29 的年度重复保日期。
assert.equal(occurrenceAt(new Date(2024, 1, 29, 12), { ...rule, unit: 'year' }, 4).getDate(), 29);

// 远期日程：按日期结束的规则不受 10000 次上限限制。
const longStart = new Date(2026, 0, 1, 12);
const longRule = { interval: 1, unit: 'day', end_type: 'date', end_value: '2100-12-31' };
const longEvent = { ...event, start_at: longStart.toISOString(), recurrence: longRule, skipped_dates: [] };
const distantDay = new Date(longStart); distantDay.setDate(distantDay.getDate() + 15000);
assert.equal(nextOccurrence(longEvent, distantDay).getTime(), distantDay.getTime());
assert.equal(isOccurrence(longEvent, distantDay), true);
assert.equal(nextOccurrence({ ...longEvent, recurrence: { ...longRule, end_value: '2030-01-01' } }, distantDay), null);
assert.equal(nextOccurrence({ ...longEvent, recurrence: { ...longRule, end_type: 'count', end_value: 3 } }, new Date(2030, 0, 1)), null);

// 提醒按触发时间排序，远期日程不会被近期日程饿死。
const now = new Date(2026, 0, 1);
const late = { ...event, id: 2, start_at: new Date(2026, 0, 20, 12).toISOString(), recurrence: null, reminder_minutes: 0 };
const early = { ...late, id: 3, start_at: new Date(2026, 0, 2, 12).toISOString() };
assert.deepEqual(reminderCandidates([late, early], now).map(item => item.event.id), [3, 2]);
// 滚动窗口（未来 30 天）之外的发生不再预排，由前台/通知响应时的 top-up 补充；
// 窗口内仍按触发时间排序，不会被更近的日程饿死（上限行为见 reminder-window.test.mjs）。
const distant = { ...late, id: 4, start_at: new Date(2026, 5, 1, 12).toISOString() };
assert.deepEqual(reminderCandidates([distant], now).map(item => item.event.id), []);
const inWindow = { ...late, id: 5, start_at: new Date(2026, 0, 15, 12).toISOString() };
assert.deepEqual(reminderCandidates([inWindow], now).map(item => item.event.id), [5]);

console.log('schedule and reminder tests passed');
