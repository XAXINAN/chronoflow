// 桌面组件展示规则：组件快照与原生渲染共用同一排序和“今天/明天”语义。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WIDGET_ROW_LIMIT,
  formatWidgetDay,
  formatWidgetDue,
  formatWidgetShortDay,
  formatWidgetTime,
  orderWidgetEvents,
} from '../src/shared/domain/widgetDisplay.ts';
import { buildWidgetData } from '../src/features/widget/widgetData.ts';

const now = new Date(2026, 11, 12, 8, 0, 0);
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

// 每类最多 3 条（TR-MOBILE-03）。
assert.equal(WIDGET_ROW_LIMIT, 3);

assert.equal(formatWidgetTime(at(12, 9, 5)), '09:05');
assert.equal(formatWidgetDay(at(12, 9), now), '今天');
assert.equal(formatWidgetDay(at(13, 9), now), '明天');
assert.equal(formatWidgetDay(at(14, 9), now), '12月14日');
assert.equal(formatWidgetShortDay(at(12, 9), now), '09:00');
assert.equal(formatWidgetShortDay(at(13, 9), now), '明天');
assert.equal(formatWidgetShortDay(at(14, 9), now), '12/14');
assert.equal(formatWidgetDue(at(12, 9), now), '今天 09:00');
assert.equal(formatWidgetDue(null, now), null);
assert.equal(formatWidgetDue('not a date', now), null);

// 未来按时间升序，今天已过去的按时间降序；更早日期不进组件展示。
const ordered = orderWidgetEvents([
  { id: 'past-early', at: at(12, 7) },
  { id: 'future-late', at: at(13, 9) },
  { id: 'past-late', at: at(12, 7, 30) },
  { id: 'future-soon', at: at(12, 9) },
  { id: 'earlier-day', at: at(11, 9) },
], now);
assert.deepEqual(ordered.map(item => item.id), ['future-soon', 'future-late', 'past-late', 'past-early']);

const event = (id, startAt) => ({
  id,
  user_id: 1,
  title: `日程 ${id}`,
  start_at: startAt,
  recurrence: null,
  skipped_dates: [],
});
const data = buildWidgetData([
  event(1, at(12, 7)),
  event(2, at(12, 9)),
  event(3, at(13, 9)),
], [], now, null, []);
assert.deepEqual(data.events.map(item => item.id), [2, 3, 1]);

// iOS systemLarge 也不得放宽到 4 条：必须使用统一的 WIDGET_ROW_LIMIT。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iosWidget = readFileSync(path.join(root, 'src/features/widget/ChronoWidget.ios.tsx'), 'utf8');
assert.doesNotMatch(iosWidget, /\blarge\s*\?\s*4\s*:\s*3\b/);
assert.match(iosWidget, /WIDGET_ROW_LIMIT/);

console.log('widget display tests passed');
