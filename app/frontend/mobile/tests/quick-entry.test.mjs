import assert from 'node:assert/strict';
import { quickEntryDate, quickEntryLocalValue, quickEntryTomorrowFallback } from '../src/shared/domain/quickEntry.ts';
assert.equal(quickEntryDate('2026-12-17T15:30')?.getMinutes(), 30);
assert.equal(quickEntryDate('2026-02-30T15:30'), null);
assert.equal(quickEntryLocalValue('2026-12-17', '2026-12-16T17:56'), '2026-12-17T17:56');
assert.equal(quickEntryLocalValue('2026-02-30', '2026-12-16T17:56'), null);
assert.equal(quickEntryLocalValue('2026-12-17T09:30', '2026-12-16T17:56'), '2026-12-17T09:30');
assert.equal(quickEntryDate('2026-12-17T25:00'), null);

const now = new Date(2026, 11, 31, 17, 56);
assert.equal(quickEntryTomorrowFallback('明天帮学生看挑战杯PPT', now, false), '2027-01-01');
assert.equal(quickEntryTomorrowFallback('明天或者后天开会', now, false), '');
assert.equal(quickEntryTomorrowFallback('明天下午开会', now, false), '');
assert.equal(quickEntryTomorrowFallback('明天开会', now, true), '');

const { recognizedEntries } = await import('../src/shared/domain/quickEntry.ts');
const first = { title: '会议', time: '2027-01-01T09:00', notes: '', place_name: '', address: '' };
const second = { title: '复盘', time: '2027-01-02', notes: '', place_name: '', address: '' };
assert.deepEqual(recognizedEntries(first), [first]);
assert.deepEqual(recognizedEntries({ ...first, items: [first, second] }), [first, second]);
