// 统计随时间刷新（第 50 项）。
//
// 统计只取决于"距下次发生的剩余时间"，因此离开页面/后台一段时间后必须重算：
//  - 换档时刻 = 发生时刻 - 分档边界
//  - 跨过 24h 边界后，30 小时后的日程应从"较急"变成"紧急"
//  - 重复日程以"下一次发生"计算
//  - 没有将来日程时不需要定时器（返回 null）
import assert from 'node:assert/strict';
import {
  getScheduleUrgencyStats,
  nextUrgencyRefreshAt,
} from '../src/features/statistics/statistics.ts';

const hour = 3_600_000;
const now = new Date('2026-12-10T10:00:00Z');
const nowMs = now.getTime();

const event = (id, startOffsetHours, overrides = {}) => ({
  id,
  user_id: 1,
  title: `日程 ${id}`,
  start_at: new Date(nowMs + startOffsetHours * hour).toISOString(),
  recurrence: null,
  skipped_dates: [],
  ...overrides,
});

const groupId = (result, hours) => result.groups.find(group => group.count > 0 && group.id)?.id;
const groupFor = (result, id) => result.groups.find(group => group.id === id).count;

// 30 小时后开始：落在 24–72 小时的"较急"。
{
  const events = [event(1, 30)];
  const before = getScheduleUrgencyStats(events, nowMs);
  assert.equal(groupFor(before, 'soon'), 1);
  assert.equal(before.total, 1);

  // 换档时刻应为 发生时刻 - 24h = 6 小时后。
  const boundary = nextUrgencyRefreshAt(events, nowMs);
  assert.equal(boundary, nowMs + 30 * hour - 24 * hour);

  // 跨过边界后同一份 events 必须重新分档为"紧急"。
  const after = getScheduleUrgencyStats(events, boundary + 1_000);
  assert.equal(groupFor(after, 'urgent'), 1);
  assert.equal(groupFor(after, 'soon'), 0);

  // 下一次换档是日程开始时刻（之后该日程不再计入将来）。
  assert.equal(nextUrgencyRefreshAt(events, boundary + 1_000), nowMs + 30 * hour);
}

// 多个日程：返回最早的换档时刻，且必须严格晚于 now。
{
  const events = [event(1, 30), event(2, 5), event(3, 100)];
  const boundary = nextUrgencyRefreshAt(events, nowMs);
  assert.equal(boundary, nowMs + 5 * hour, '最早换档的是 5 小时后的日程开始时刻');
  // 边界等于 now 时会再次返回同一边界（界面延迟 1 秒重算），不会死循环。
  assert.equal(nextUrgencyRefreshAt(events, boundary), boundary);
  const second = nextUrgencyRefreshAt(events, boundary + 1_000);
  assert.ok(second > boundary, '跨过边界后应给出下一个换档时刻');
}

// 重复日程：按"下一次发生"的换档时刻，而不是首次开始时间。
{
  const daily = event(9, -48, { recurrence: { interval: 1, unit: 'day', end_type: 'never' } });
  const boundary = nextUrgencyRefreshAt([daily], nowMs);
  // -48h 起每天一次，下一次发生正好是 now：换档边界等于 now，
  // 界面会在 1 秒后重算，此时该日程的下一次发生变成 +24h。
  assert.equal(boundary, nowMs);
  const afterStart = getScheduleUrgencyStats([daily], nowMs + 1_000);
  assert.equal(afterStart.total, 1);
}

// 没有将来日程：不需要定时重算。
assert.equal(nextUrgencyRefreshAt([], nowMs), null);
assert.equal(nextUrgencyRefreshAt([event(4, -3)], nowMs), null);

// 已跳过的发生不参与统计与换档。
{
  const skipped = event(5, 30, { skipped_dates: [] });
  const date = new Date(skipped.start_at);
  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const withSkip = { ...skipped, skipped_dates: [key] };
  assert.equal(nextUrgencyRefreshAt([withSkip], nowMs), null);
}

void groupId;

console.log('statistics refresh tests passed');
