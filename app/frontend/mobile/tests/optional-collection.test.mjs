import assert from 'node:assert/strict';
import { settleOptionalCollection } from '../src/shared/domain/optionalCollection.ts';

assert.deepEqual(await settleOptionalCollection(async () => [1, 2]), { ok: true, items: [1, 2] });
assert.deepEqual(await settleOptionalCollection(async () => { throw new Error('group api unavailable'); }), { ok: false });

const calls = [];
await settleOptionalCollection(async () => {
  calls.push('called');
  return [];
});
assert.deepEqual(calls, ['called']);
