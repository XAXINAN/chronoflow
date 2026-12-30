import assert from 'node:assert/strict';
import { quickEntryDate, quickEntryLocalValue, quickEntryTomorrowFallback, recognizedTimeLabel, recognizedTimeRange } from '../src/shared/domain/quickEntry.ts';
assert.equal(quickEntryDate('2026-12-17T15:30')?.getMinutes(), 30);
assert.equal(quickEntryDate('2027-01-07T12:00')?.getHours(), 12);
assert.equal(quickEntryDate('2027-01-07T00:00')?.getHours(), 0);
assert.equal(quickEntryDate('2026-02-30T15:30'), null);
assert.equal(quickEntryLocalValue('2026-12-17', '2026-12-16T17:56'), '2026-12-17T17:56');
assert.equal(quickEntryLocalValue('2026-02-30', '2026-12-16T17:56'), null);
assert.equal(quickEntryLocalValue('2026-12-17T09:30', '2026-12-16T17:56'), '2026-12-17T09:30');
assert.equal(quickEntryDate('2026-12-17T25:00'), null);
assert.deepEqual(recognizedTimeRange({ time: '2026-12-17T09:00' }), { start: '2026-12-17T09:00', end: '' });
assert.deepEqual(recognizedTimeRange({ time: '', start_time: '2026-12-17T09:00', end_time: '2026-12-17T11:00' }), { start: '2026-12-17T09:00', end: '2026-12-17T11:00' });
assert.deepEqual(recognizedTimeRange({ time: '', start_time: '', end_time: '2026-12-17T18:00' }), { start: '', end: '2026-12-17T18:00' });
assert.equal(recognizedTimeLabel({ time: '2026-12-17T09:00' }), '开始于 2026-12-17 09:00');
assert.equal(recognizedTimeLabel({ time: '', start_time: '', end_time: '2026-12-17T18:00' }), '结束于 2026-12-17 18:00');
assert.equal(recognizedTimeLabel({ time: '', start_time: '2026-12-17T09:00', end_time: '2026-12-17T11:00' }), '2026-12-17 09:00–2026-12-17 11:00');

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

const { quickEntryAttachments } = await import('../src/shared/domain/quickEntry.ts');
const quickFile = { id: 1 }, regularFile = { id: 2 }, stagedFile = { pending: true, localId: 'quick' }, sharedFile = { pending: true, localId: 'shared' };
assert.deepEqual(quickEntryAttachments([quickFile, regularFile, sharedFile], [{ id: 1, pending: stagedFile }, { pending: stagedFile }]), [quickFile, stagedFile]);
assert.deepEqual(quickEntryAttachments([regularFile, sharedFile], [{ id: 1, pending: stagedFile }]), []);
assert.deepEqual(quickEntryAttachments([regularFile, sharedFile], []), []);

const { recognizedAddress, recognizedEventEntry } = await import('../src/shared/domain/quickEntry.ts');
assert.equal(recognizedAddress('杭州大厦', 'A座8楼'), '杭州大厦 A座8楼');
assert.equal(recognizedAddress('杭州大厦', '杭州大厦A座8楼'), '杭州大厦A座8楼');
assert.equal(recognizedAddress('杭州大厦A座', '杭州大厦'), '杭州大厦A座');
assert.deepEqual(recognizedEventEntry({ ...first, place_name: '杭州大厦', address: 'A座8楼', latitude: 30, longitude: 120 }), { ...first, place_name: '', address: '杭州大厦 A座8楼' });
assert.deepEqual(recognizedEventEntry({ ...first, start_time: '', end_time: '2027-01-01T18:00' }), { ...first, start_time: '', end_time: '2027-01-01T18:00', place_name: '', address: '' });
