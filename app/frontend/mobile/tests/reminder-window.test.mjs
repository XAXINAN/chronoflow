// 提醒滚动窗口与 top-up 计划（第 49 项）。
//
// 只排"未来 30 天内、最近 60 条"提醒；用纯函数验证：
//  - 窗口外的发生不会被排（不假装能排无限远）
//  - 密集日程被截断时必须报 truncated（界面据此说明产品约束）
//  - 换个时间点重新计算即可补齐（这就是前台 / 通知响应时的 top-up 语义）
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_SCHEDULED_REMINDERS,
  REMINDER_HORIZON_MS,
  REMINDER_PER_EVENT_LIMIT,
  planReminders,
  reminderCandidates,
} from '../src/features/calendar/reminders.ts';

const now = new Date(2026, 0, 1, 9, 0, 0);
const hour = 3_600_000;
const day = 24 * hour;

const event = (id, overrides = {}) => ({
  id,
  user_id: 1,
  title: `日程 ${id}`,
  start_at: new Date(now.getTime() + 2 * hour).toISOString(),
  recurrence: null,
  skipped_dates: [],
  reminder_minutes: 0,
  ...overrides,
});

assert.equal(MAX_SCHEDULED_REMINDERS, 60);
assert.equal(REMINDER_HORIZON_MS, 30 * day);

// 基础：窗口内的提醒按触发时间排序。
{
  const plan = planReminders([
    event(1, { start_at: new Date(now.getTime() + 5 * day).toISOString() }),
    event(2, { start_at: new Date(now.getTime() + 1 * day).toISOString() }),
  ], now);
  assert.deepEqual(plan.candidates.map(candidate => candidate.event.id), [2, 1]);
  assert.equal(plan.truncated, false);
  assert.equal(plan.horizonEnd, now.getTime() + REMINDER_HORIZON_MS);
}

// 窗口外：31 天后的日程不会排定，但也不算"排不下"。
{
  const plan = planReminders([event(3, { start_at: new Date(now.getTime() + 31 * day).toISOString() })], now);
  assert.equal(plan.candidates.length, 0);
  assert.equal(plan.truncated, false);
}

// 提前提醒（开始前 10 分钟）不会误判窗口：发生时间算窗口。
{
  const plan = planReminders([event(4, { reminder_minutes: 10, start_at: new Date(now.getTime() + 30 * day).toISOString() })], now);
  assert.equal(plan.candidates.length, 1);
  assert.equal(plan.candidates[0].trigger.getTime(), now.getTime() + 30 * day - 10 * 60_000);
}

// 密集日程：窗口内超过 60 条 → 只排 60 条并标记 truncated。
{
  const dense = Array.from({ length: 100 }, (_, index) => event(100 + index, {
    start_at: new Date(now.getTime() + (index + 1) * hour).toISOString(),
  }));
  const plan = planReminders(dense, now);
  assert.equal(plan.candidates.length, MAX_SCHEDULED_REMINDERS);
  assert.equal(plan.truncated, true, '排不下时必须告知界面');
  assert.deepEqual(plan.candidates.map(candidate => candidate.event.id), Array.from({ length: 60 }, (_, index) => 100 + index));
}

// 单个高频日程：每事件上限保护，避免占满全部额度。
{
  const daily = event(500, {
    recurrence: { interval: 1, unit: 'day', end_type: 'never' },
    start_at: new Date(now.getTime() + hour).toISOString(),
  });
  const plan = planReminders([daily], now, { horizonMs: 400 * day });
  assert.equal(plan.candidates.length, REMINDER_PER_EVENT_LIMIT);
  assert.equal(plan.truncated, true);
}

// 长期不打开应用：现在排到的只有窗口内部分；重新计算（top-up）后能排到后续发生。
{
  const weekly = event(600, {
    recurrence: { interval: 1, unit: 'week', end_type: 'never' },
    start_at: new Date(now.getTime() + day).toISOString(),
  });
  const firstPlan = planReminders([weekly], now);
  assert.ok(firstPlan.candidates.length > 0);
  const lastScheduled = firstPlan.candidates[firstPlan.candidates.length - 1].trigger.getTime();
  assert.ok(lastScheduled <= now.getTime() + REMINDER_HORIZON_MS, '窗口外的发生不应被排定');

  // 40 天后再次打开应用（模拟长期离线后 top-up）：仍能排出新的提醒。
  const later = new Date(now.getTime() + 40 * day);
  const topUp = planReminders([weekly], later);
  assert.ok(topUp.candidates.length > 0);
  assert.ok(topUp.candidates[0].trigger.getTime() > later.getTime(), 'top-up 只排未来提醒');
}

// 兼容旧接口：返回数组，且默认上限一致。
{
  const list = reminderCandidates([event(700)], now);
  assert.ok(Array.isArray(list));
  assert.equal(list.length, 1);
}

// 个人与群日程数字 ID 相同、时间也相同时，本地通知标识不能互相覆盖。
{
  const start = new Date(now.getTime() + 3 * hour).toISOString();
  const personal = event(42, { title: '同名事项', start_at: start });
  const group = event(42, {
    title: '同名事项',
    start_at: start,
    source: 'group',
    group_id: 7,
    group_event_id: 42,
    occurrence_date: '2026-01-01',
  });
  const plan = planReminders([personal, group], now);
  assert.equal(plan.candidates.length, 2);
  assert.notEqual(plan.candidates[0].identifier, plan.candidates[1].identifier);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFileSync(path.join(root, relative), 'utf8');
assert.match(read('src/app/AppContent.tsx'), /useReminderSync\(mergedCalendarEvents, token, account\?\.id \?\? null\)/);
assert.match(
  read('src/features/groups/groupService.ts'),
  /reminder_minutes: event\.in_audience && event\.my_reminder_enabled \? event\.my_reminder_minutes : null/,
);

console.log('reminder window tests passed');
