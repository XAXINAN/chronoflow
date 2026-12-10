import assert from 'node:assert/strict';
import { createTokenStore } from '../src/shared/services/tokenStore.ts';

function storage(initial = null) {
  let value = initial;
  return {
    get: async () => value,
    set: async next => { value = next; },
    remove: async () => { value = null; },
  };
}

const legacy = storage('old');
const secure = storage();
const tokens = createTokenStore(legacy, secure);
assert.equal(await tokens.get(), 'old');
assert.equal(await secure.get(), 'old');
assert.equal(await legacy.get(), null);
await legacy.set('stale-copy');
assert.equal(await tokens.get(), 'old');
assert.equal(await legacy.get(), null);
await tokens.set('new');
assert.equal(await secure.get(), 'new');

const brokenLegacy = { ...storage('stale'), remove: async () => { throw new Error('storage unavailable'); } };
const otherSecure = storage('secret');
await assert.rejects(createTokenStore(brokenLegacy, otherSecure).remove(), /storage unavailable/);
assert.equal(await otherSecure.get(), null);

const failedMigrationSecure = storage();
const failedMigration = createTokenStore(brokenLegacy, failedMigrationSecure);
await assert.rejects(failedMigration.set('new-session'), /storage unavailable/);
assert.equal(await failedMigrationSecure.get(), null);

const web = storage();
const webTokens = createTokenStore(web, null);
await webTokens.set('web-token');
assert.equal(await webTokens.get(), 'web-token');
await webTokens.remove();
assert.equal(await webTokens.get(), null);

let resumeRead;
let signalReadStarted;
const readStarted = new Promise(resolve => { signalReadStarted = resolve; });
const delayedLegacy = storage('old-session');
const originalGet = delayedLegacy.get;
delayedLegacy.get = async () => { await new Promise(resolve => { resumeRead = resolve; signalReadStarted(); }); return originalGet(); };
const migratedSecure = storage();
const concurrent = createTokenStore(delayedLegacy, migratedSecure);
const migrating = concurrent.get();
await readStarted;
const removing = concurrent.remove();
resumeRead();
await Promise.all([migrating, removing]);
assert.equal(await migratedSecure.get(), null);
assert.equal(await originalGet(), null);

let firstWrite = true;
const flaky = storage();
const write = flaky.set;
flaky.set = async value => { if (firstWrite) { firstWrite = false; throw new Error('temporary'); } await write(value); };
const retryable = createTokenStore(flaky, null);
await assert.rejects(retryable.set('failed'), /temporary/);
await retryable.set('recovered');
assert.equal(await retryable.get(), 'recovered');
await retryable.remove();
assert.equal(await retryable.get(), null);
