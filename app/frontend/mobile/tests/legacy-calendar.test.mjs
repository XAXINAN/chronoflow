import assert from 'node:assert/strict';
import { clearLegacyIosEntries } from '../src/features/calendar/legacyCalendar.ts';

const entries = { a: { systemId: '1' }, b: { systemId: '2' }, duplicate: { systemId: '1' } };
const removed = [];
const checkpoints = [];
await clearLegacyIosEntries('owned', entries, async id => ({
  calendarId: id === '1' ? 'owned' : 'someone-else',
  delete: async () => { removed.push(id); },
}), async remaining => { checkpoints.push(remaining); });
assert.deepEqual(removed, ['1']);
assert.deepEqual(Object.keys(checkpoints[0]), ['b']);
assert.deepEqual(checkpoints[1], {});

const retry = [];
await assert.rejects(clearLegacyIosEntries('owned', entries, async id => {
  if (id === '2') throw new Error('permission lost');
  return { calendarId: 'owned', delete: async () => {} };
}, async remaining => { retry.push(remaining); }), /permission lost/);
assert.deepEqual(Object.keys(retry[0]), ['b']);
await clearLegacyIosEntries('owned', retry[0], async () => { throw { code: 'ERR_EVENT_NOT_FOUND' }; }, async remaining => { assert.deepEqual(remaining, {}); });
console.log('legacy calendar migration tests passed');
