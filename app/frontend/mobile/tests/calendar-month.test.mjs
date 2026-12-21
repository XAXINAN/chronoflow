import assert from 'node:assert/strict';
import { CALENDAR_DAY_CELLS, buildMonthDays, daysWithEvents } from '../src/features/calendar/calendarMonth.ts';
import { dateKey } from '../src/features/calendar/schedule.ts';

const month = new Date(2026, 0, 15);
const days = buildMonthDays(month);
assert.equal(CALENDAR_DAY_CELLS, 42);
assert.equal(days.length, 42);
assert.equal(days[0].getDay(), 1, 'month grid starts on Monday');
assert.equal(dateKey(days[0]), '2025-12-29');
for (let index = 1; index < days.length; index += 1) {
  assert.equal(days[index].getTime() - days[index - 1].getTime(), 24 * 3_600_000);
}

const event = {
  id: 1, user_id: 1, title: '日程',
  start_at: new Date(2026, 0, 5, 10, 0).toISOString(),
  recurrence: null, skipped_dates: [],
};
const marked = daysWithEvents([event], days);
assert.deepEqual([...marked], ['2026-01-05']);
console.log('calendar month tests passed');
