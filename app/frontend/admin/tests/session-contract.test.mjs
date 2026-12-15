// 认证状态契约测试：区分「会话失效」与「普通权限不足」，覆盖停用账号、停用租户、普通 403 与 401。
import assert from 'node:assert/strict';
import { classifySessionFailure, sessionInvalidMessage } from '../src/shared/domain/session.ts';
import { AdminApiError, request, setSessionInvalidHandler, setTokenProvider } from '../src/shared/services/api.ts';

assert.equal(classifySessionFailure({ status: 401 }), 'unauthenticated');
assert.equal(classifySessionFailure({ status: 403, detail: '管理员账号已停用' }), 'account_disabled');
assert.equal(classifySessionFailure({ status: 403, detail: 'Account disabled' }), 'account_disabled');
assert.equal(classifySessionFailure({ status: 403, detail: '所属租户已停用，请联系平台管理员' }), 'tenant_disabled');
assert.equal(classifySessionFailure({ status: 403, detail: '租户已停用' }), 'tenant_disabled');

// 普通权限不足不能被当成退出信号。
assert.equal(classifySessionFailure({ status: 403, detail: '没有该组织的管理权限' }), null);
assert.equal(classifySessionFailure({ status: 403, detail: '仅平台管理员可执行此操作' }), null);
assert.equal(classifySessionFailure({ status: 403, detail: '该账号没有部门管理权限' }), null);
assert.equal(classifySessionFailure({ status: 500, detail: '管理员账号已停用' }), null);

// 机器可读 code 优先于文案，便于后端后续稳定契约。
assert.equal(classifySessionFailure({ status: 403, code: 'ACCOUNT_DISABLED', detail: '任意文案' }), 'account_disabled');
assert.equal(classifySessionFailure({ status: 403, code: 'tenant_disabled' }), 'tenant_disabled');
assert.equal(classifySessionFailure({ status: 403, code: 'tenant_disabled', detail: '管理员账号已停用' }), 'tenant_disabled');

assert.equal(sessionInvalidMessage('account_disabled'), '账号已被停用，请联系平台管理员');
assert.equal(sessionInvalidMessage('tenant_disabled'), '所属租户已停用，请联系平台管理员');
assert.equal(sessionInvalidMessage('unauthenticated'), '登录已失效，请重新登录');

const originalFetch = globalThis.fetch;
try {
  setTokenProvider(() => 'session-token');
  const events = [];
  const listen = () => setSessionInvalidHandler(invalid => events.push(invalid));

  listen();
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: '管理员账号已停用' }), { status: 403 });
  await assert.rejects(request('/admin/me'), error => error instanceof AdminApiError
    && error.status === 403
    && error.isSessionInvalid
    && error.sessionReason === 'account_disabled');
  assert.deepEqual(events, [{ token: 'session-token', reason: 'account_disabled' }]);
  events.length = 0;

  // 普通 403：请求失败但不清会话。
  listen();
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: '没有该组织的管理权限' }), { status: 403 });
  await assert.rejects(request('/department-admin/organizations/1/feedback'), error => error instanceof AdminApiError
    && error.status === 403
    && !error.isSessionInvalid
    && error.sessionReason === null);
  assert.equal(events.length, 0);

  // 停用租户。
  listen();
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: '所属租户已停用，请联系平台管理员' }), { status: 403 });
  await assert.rejects(request('/admin/me'), error => error instanceof AdminApiError && error.sessionReason === 'tenant_disabled');
  assert.deepEqual(events, [{ token: 'session-token', reason: 'tenant_disabled' }]);
  events.length = 0;

  // 后端改用稳定 code 时仍能识别。
  listen();
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 'account_disabled', detail: 'ignored' }), { status: 403 });
  await assert.rejects(request('/admin/me'), error => error instanceof AdminApiError && error.sessionReason === 'account_disabled');
  assert.deepEqual(events, [{ token: 'session-token', reason: 'account_disabled' }]);
  events.length = 0;

  // 401 始终是会话失效。
  listen();
  globalThis.fetch = async () => new Response('{}', { status: 401 });
  await assert.rejects(request('/admin/me'), error => error instanceof AdminApiError && error.isSessionInvalid && error.sessionReason === 'unauthenticated');
  assert.deepEqual(events, [{ token: 'session-token', reason: 'unauthenticated' }]);

  // 同一凭证并发失效只处理一次；换另一个账号的 token 后仍能再次触发（账号切换）。
  events.length = 0;
  listen();
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: '管理员账号已停用' }), { status: 403 });
  await assert.rejects(request('/admin/me', {}, 'session-token'));
  await assert.rejects(request('/admin/tenants', {}, 'session-token'));
  assert.equal(events.length, 1, 'same token must notify once');
  await assert.rejects(request('/admin/me', {}, 'next-session-token'));
  assert.deepEqual(events.map(event => event.token), ['session-token', 'next-session-token']);

  assert.equal(new AdminApiError(401, '登录已失效').isSessionInvalid, true);
  assert.equal(new AdminApiError(403, '没有权限').isSessionInvalid, false);
} finally {
  setSessionInvalidHandler(null);
  setTokenProvider(() => '');
  globalThis.fetch = originalFetch;
}

console.log('session contract tests passed');
