import assert from 'node:assert/strict';
import { api, setUnauthorizedHandler } from '../src/shared/services/api.ts';

const originalFetch = globalThis.fetch;
const notifications = [];
setUnauthorizedHandler(token => notifications.push(token));
try {
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: '没有执行此操作的权限' }), { status: 403 });
  await assert.rejects(api('/permission', 'first-token'));
  assert.deepEqual(notifications, []);

  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Account disabled' }), { status: 403 });
  await assert.rejects(api('/profile', 'first-token'));
  await assert.rejects(api('/profile', 'first-token'));
  assert.deepEqual(notifications, ['first-token']);

  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Invalid token' }), { status: 401 });
  await assert.rejects(api('/profile', 'second-token'));
  assert.deepEqual(notifications, ['first-token', 'second-token']);
  await assert.rejects(api('/login'));
  assert.deepEqual(notifications, ['first-token', 'second-token']);
} finally {
  globalThis.fetch = originalFetch;
  setUnauthorizedHandler(null);
}
