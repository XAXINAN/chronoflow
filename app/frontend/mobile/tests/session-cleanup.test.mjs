import assert from 'node:assert/strict';
import { clearPersistedSession } from '../src/shared/services/sessionCleanup.ts';

let preferencesAttempted = false;
const result = await clearPersistedSession(
  async () => { throw new Error('secure storage unavailable'); },
  async () => { preferencesAttempted = true; },
);
assert.deepEqual(result, { tokenCleared: false, preferencesCleared: true });
assert.equal(preferencesAttempted, true);
assert.deepEqual(await clearPersistedSession(async () => {}, async () => { throw new Error('failed'); }),
  { tokenCleared: true, preferencesCleared: false });
