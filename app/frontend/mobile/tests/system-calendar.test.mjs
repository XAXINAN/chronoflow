// 系统日历同步的纯函数规则：发生窗口、重复/跳过、差量增删改与状态解析。
import assert from 'node:assert/strict';
import {
  SYSTEM_CALENDAR_MAX_OCCURRENCES,
  SYSTEM_CALENDAR_TITLE,
  parseSystemCalendarState,
  planSystemCalendarOccurrences,
  planSystemCalendarSync,
  systemCalendarLocation,
} from '../src/features/calendar/systemCalendarPlan.ts';
import { addDays, dateKey } from '../src/features/calendar/schedule.ts';

const now = new Date(2026, 11, 12, 9, 0, 0);
const event = (overrides) => ({
  id: 1,
  user_id: 1,
  title: '会议',
  start_at: new Date(2026, 11, 12, 10, 0, 0).toISOString(),
  notes: null,
  place_name: null,
  address: null,
  recurrence: null,
  skipped_dates: [],
  ...overrides,
});

// 窗口：最近 30 天到未来 180 天。窗口外的单次日程不写入。
const inside = event({ id: 1, title: '今天' });
const recent = event({ id: 2, title: '上周', start_at: addDays(now, -10).toISOString() });
const tooOld = event({ id: 3, title: '上个月', start_at: addDays(now, -40).toISOString() });
const tooFar = event({ id: 4, title: '明年', start_at: addDays(now, 200).toISOString() });
const plan = planSystemCalendarOccurrences([inside, recent, tooOld, tooFar], now);
assert.deepEqual(plan.occurrences.map(item => item.eventId), [2, 1]);
assert.equal(plan.truncated, false);

// 日程按时间点写入，开始时间和结束时间相同；地点名称和详细地址合并；备注去除首尾空白。
const detailed = event({
  id: 5,
  title: '评审',
  place_name: ' 三号楼 ',
  address: ' 三楼会议室 ',
  notes: ' 带上文档 ',
});
const detailedPlan = planSystemCalendarOccurrences([detailed], now);
const first = detailedPlan.occurrences[0];
assert.equal(first.end.getTime(), first.start.getTime());
assert.equal(first.location, '三号楼 · 三楼会议室');
assert.equal(first.notes, '带上文档');
assert.equal(systemCalendarLocation(event({ place_name: '', address: null })), null);

// 重复日程按发生展开，跳过日期不写入；按次数结束的规则只产生指定次数。
const recurring = event({
  id: 6,
  title: '站会',
  start_at: new Date(2026, 11, 12, 10, 0, 0).toISOString(),
  recurrence: { interval: 1, unit: 'day', end_type: 'count', end_value: 10 },
  skipped_dates: [dateKey(addDays(now, 1))],
});
const recurringPlan = planSystemCalendarOccurrences([recurring], now);
assert.equal(recurringPlan.occurrences.length, 9);
assert.equal(recurringPlan.occurrences.some(item => dateKey(item.start) === dateKey(addDays(now, 1))), false);
assert.equal(recurringPlan.occurrences.some(item => item.eventId === 6 && item.title === '站会'), true);

// 组织日程不写入个人系统日历。
const organization = event({ id: 7, organization_name: '某组织' });
assert.equal(planSystemCalendarOccurrences([organization], now).occurrences.length, 0);

// 大量重复日程超过总量上限时截断并标记，避免一次写入数千条系统事件。
const daily = Array.from({ length: 5 }, (_, index) => event({
  id: 10 + index,
  title: `每日${index}`,
  recurrence: { interval: 1, unit: 'day', end_type: 'never' },
}));
const capped = planSystemCalendarOccurrences(daily, now);
assert.equal(capped.occurrences.length, SYSTEM_CALENDAR_MAX_OCCURRENCES);
assert.equal(capped.truncated, true);

// 差量：相同键且指纹相同不动；标题变化更新；消失的发生删除；新增的发生创建。
const base = planSystemCalendarOccurrences([detailed], now).occurrences[0];
const entries = {
  [base.key]: { systemId: 'sys-1', fingerprint: base.fingerprint },
  'old:1': { systemId: 'sys-old', fingerprint: 'old' },
};
const unchanged = planSystemCalendarSync([base], entries);
assert.deepEqual(unchanged, [{ type: 'delete', key: 'old:1', systemId: 'sys-old' }]);

const renamed = planSystemCalendarOccurrences([{ ...detailed, title: '新评审' }], now).occurrences[0];
const changed = planSystemCalendarSync([renamed], {
  [base.key]: { systemId: 'sys-1', fingerprint: base.fingerprint },
});
assert.deepEqual(changed, [{ type: 'update', occurrence: renamed, systemId: 'sys-1' }]);

const added = planSystemCalendarSync([base], {});
assert.deepEqual(added, [{ type: 'create', occurrence: base }]);

// 状态解析：损坏/缺字段视为无效，合法结构可往返。
const state = { calendarId: 'cal-1', accountId: 7, entries: { '1:2': { systemId: 'sys-1', fingerprint: 'f' } } };
assert.deepEqual(parseSystemCalendarState(JSON.stringify(state)), state);
assert.equal(parseSystemCalendarState('not json'), null);
assert.equal(parseSystemCalendarState(JSON.stringify({ calendarId: 'c', accountId: 1, entries: [] })), null);
assert.equal(parseSystemCalendarState(JSON.stringify({ calendarId: 'c', accountId: '1', entries: {} })), null);
assert.equal(parseSystemCalendarState(JSON.stringify({ calendarId: '', accountId: 1, entries: {} })), null);
assert.equal(parseSystemCalendarState(JSON.stringify({ calendarId: 'c', accountId: 1, entries: { a: { systemId: '' } } })), null);

// 日历名称固定，避免用户误删其他日历。
assert.equal(SYSTEM_CALENDAR_TITLE, '时纪流');

console.log('system calendar tests passed');
