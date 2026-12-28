import assert from 'node:assert/strict';
import { api, ApiError, handleAuthenticationFailure, setUnauthorizedHandler } from '../src/shared/services/api.ts';

const originalFetch = globalThis.fetch;
const notifications = [];
setUnauthorizedHandler(token => notifications.push(token));
try {
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: '没有执行此操作的权限' }), { status: 403 });
  await assert.rejects(api('/permission', 'first-token'));
  assert.deepEqual(notifications, []);

  globalThis.fetch = async () => new Response('{}', { status: 403 });
  await assert.rejects(api('/permission', 'first-token'), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.isUnauthorized, false);
    assert.equal(error.message, '没有执行此操作的权限');
    return true;
  });

  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Account disabled' }), { status: 403 });
  await assert.rejects(api('/profile', 'first-token'), error => error.isUnauthorized);
  await assert.rejects(api('/profile', 'first-token'));
  assert.deepEqual(notifications, ['first-token']);

  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Invalid token' }), { status: 401 });
  await assert.rejects(api('/profile', 'second-token'));
  assert.deepEqual(notifications, ['first-token', 'second-token']);
  await assert.rejects(api('/login'));
  assert.deepEqual(notifications, ['first-token', 'second-token']);
  handleAuthenticationFailure(403, 'permission denied', 'stream-token');
  assert.deepEqual(notifications, ['first-token', 'second-token']);
  handleAuthenticationFailure(401, 'Invalid token', 'stream-token');
  handleAuthenticationFailure(401, 'Invalid token', 'stream-token');
  assert.deepEqual(notifications, ['first-token', 'second-token', 'stream-token']);
  globalThis.fetch = async () => new Response('null', { status: 401 });
  await assert.rejects(api('/profile', 'null-body-token'));
  assert.deepEqual(notifications, ['first-token', 'second-token', 'stream-token', 'null-body-token']);
  const reasons = [];
  setUnauthorizedHandler((token, code) => reasons.push({ token, code }));
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: 'Session invalid', code: 'session_invalid' }), { status: 401 });
  await assert.rejects(api('/profile', 'replaced-token'));
  assert.deepEqual(reasons, [{ token: 'replaced-token', code: 'session_invalid' }]);
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.headers.get('X-Trace'), 'trace-id');
    assert.equal(init.headers.get('Authorization'), 'Bearer current');
    return new Response('{}');
  };
  await api('/headers', 'current', { headers: [['X-Trace', 'trace-id'], ['Authorization', 'Bearer old']] });

  // 后端整条请求的 422（loc 只有 body）也必须展示真实原因，不能被降级成空泛“请求失败”。
  globalThis.fetch = async () => new Response(JSON.stringify({
    detail: [{ loc: ['body'], msg: '法律政策版本已更新，请重新同意并提交当前版本', type: 'value_error' }],
  }), { status: 422 });
  await assert.rejects(api('/auth/verify'), error => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.message, '法律政策版本已更新，请重新同意并提交当前版本');
    return true;
  });
} finally {
  globalThis.fetch = originalFetch;
  setUnauthorizedHandler(null);
}
