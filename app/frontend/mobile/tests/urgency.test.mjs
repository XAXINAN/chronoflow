import assert from 'node:assert/strict';
import { URGENCY_BANDS, URGENCY_BOUNDARIES_HOURS, urgencyGroupForHours } from '../src/shared/domain/urgency.ts';
import { getScheduleUrgencyStats } from '../src/features/statistics/statistics.ts';
import { taskBarGroupFor } from '../src/features/taskbar/model.ts';

assert.equal(URGENCY_BANDS.length, 5);
assert.deepEqual([...URGENCY_BOUNDARIES_HOURS], [0, 24, 72, 168, 720]);
assert.equal(urgencyGroupForHours(-1), 'urgent');
assert.equal(urgencyGroupForHours(24), 'urgent');
assert.equal(urgencyGroupForHours(24.1), 'soon');
assert.equal(urgencyGroupForHours(72), 'soon');
assert.equal(urgencyGroupForHours(100), 'upcoming');
assert.equal(urgencyGroupForHours(168), 'upcoming');
assert.equal(urgencyGroupForHours(200), 'planned');
assert.equal(urgencyGroupForHours(720), 'planned');
assert.equal(urgencyGroupForHours(800), 'later');

const now = Date.parse('2026-12-10T10:00:00Z');
const event = (id, hours) => ({
  id, user_id: 1, title: `日程 ${id}`,
  start_at: new Date(now + hours * 3_600_000).toISOString(),
  recurrence: null, skipped_dates: [],
});
const events = [event(1, 6), event(2, 30), event(3, 100), event(4, 200), event(5, 800)];
const stats = getScheduleUrgencyStats(events, now);
assert.equal(stats.total, 5);
for (const [index, group] of stats.groups.entries()) {
  assert.equal(group.id, URGENCY_BANDS[index].id);
  assert.equal(group.label, URGENCY_BANDS[index].label);
  assert.equal(group.hint, URGENCY_BANDS[index].hint);
  assert.equal(group.count, 1, `${group.id} should contain one event`);
}

// 任务条分组与统计分档必须保持同一套边界。
for (const [hours, expected] of [[6, 'urgent'], [30, 'soon'], [100, 'upcoming'], [200, 'planned'], [800, 'later']]) {
  assert.equal(taskBarGroupFor(new Date(now + hours * 3_600_000).toISOString(), now), expected);
}
console.log('urgency rule tests passed');
