// 时区边界与带偏移的时间序列化（第 68 项）。
//
// 旧行为：`new Date(startAt).toISOString()` 发送 UTC，服务端按 UTC 取本地日期校验
// 重复日程结束日期，跨时区边界时与用户看到的日期不一致。
// 新行为：发送带设备时区偏移的时间（如 2026-01-01T00:30:00+08:00）。
import assert from 'node:assert/strict';
import {
  dateKey,
  formatOffsetDateTime,
  localInput,
  nextOccurrence,
  toLocalOffsetString,
} from '../src/features/calendar/schedule.ts';

// 同一时刻：UTC 2025-12-31T16:30Z = 北京时间 2026-01-01 00:30。
const instant = new Date(Date.UTC(2025, 11, 31, 16, 30, 0));

// 带 +08:00 偏移时，日期部分是用户本地看到的 2026-01-01。
assert.equal(formatOffsetDateTime(instant, 480), '2026-01-01T00:30:00+08:00');
assert.equal(formatOffsetDateTime(instant, 480).slice(0, 10), '2026-01-01');

// 服务端用 start_at 的偏移取本地日期（OffsetDateTime.toLocalDate）：
// 结束日期 2025-12-31 早于 2026-01-01 → 返回 422。
assert.ok('2025-12-31' < formatOffsetDateTime(instant, 480).slice(0, 10));
// 旧的 UTC 行为会把日期变成 2025-12-31，从而误判“结束日期等于今天”是合法的。
assert.equal(instant.toISOString().slice(0, 10), '2025-12-31');

// 往返解析保持同一绝对时刻（服务端与移动端都用 ISO 偏移解析）。
assert.equal(new Date(formatOffsetDateTime(instant, 480)).getTime(), instant.getTime());
assert.equal(new Date(formatOffsetDateTime(instant, -300)).getTime(), instant.getTime());

// 各种偏移的格式（含半小时/45 分钟时区）。
assert.equal(formatOffsetDateTime(instant, 0), '2025-12-31T16:30:00+00:00');
assert.equal(formatOffsetDateTime(instant, -300), '2025-12-31T11:30:00-05:00');
assert.equal(formatOffsetDateTime(instant, 330), '2025-12-31T22:00:00+05:30');
assert.equal(formatOffsetDateTime(instant, 345), '2025-12-31T22:15:00+05:45');
// 非有限偏移按 0 处理，不产生 NaN。
assert.equal(formatOffsetDateTime(instant, Number.NaN), '2025-12-31T16:30:00+00:00');

// 设备时区版本：解析回来仍是同一时刻，且与显式设备偏移一致。
const local = toLocalOffsetString(instant);
assert.equal(new Date(local).getTime(), instant.getTime());
assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
assert.equal(local, formatOffsetDateTime(instant, -instant.getTimezoneOffset()));

// 日历 / 提醒使用解析后的绝对时刻，不受字符串里的偏移影响。
const start = new Date(Date.UTC(2026, 0, 1, 4, 0, 0)); // 12:00 +08:00
const event = {
  id: 1,
  user_id: 1,
  title: '跨时区日程',
  start_at: formatOffsetDateTime(start, 480),
  recurrence: { interval: 1, unit: 'day', end_type: 'never' },
  skipped_dates: [],
  reminder_minutes: 0,
};
assert.equal(new Date(event.start_at).getTime(), start.getTime());
assert.equal(nextOccurrence(event, new Date(start.getTime() - 1)).getTime(), start.getTime());
assert.equal(nextOccurrence(event, new Date(start.getTime() + 1)).getTime(), start.getTime() + 24 * 3_600_000);
assert.equal(dateKey(new Date(event.start_at)), dateKey(start), '日期键基于设备本地时区，与发送格式无关');

// 编辑界面使用本地输入字符串；发送格式的日期/时间部分必须与它完全一致。
const localDate = new Date(2026, 0, 1, 0, 30);
assert.equal(localInput(localDate), '2026-01-01T00:30');
assert.equal(formatOffsetDateTime(localDate, -localDate.getTimezoneOffset()).slice(0, 16), localInput(localDate));

// 本地 00:30 跨到前一天结束时，日期部分不能回退。
assert.equal(formatOffsetDateTime(new Date(2026, 0, 1, 0, 30), -new Date(2026, 0, 1, 0, 30).getTimezoneOffset()).slice(0, 10), '2026-01-01');

console.log('datetime offset tests passed');
