// 修改密码分两步：先验证短信验证码换票，再携带凭证和新密码提交；已有密码时附带旧密码。
import assert from 'node:assert/strict';
import { changePassword, verifyPasswordCode } from '../src/features/security/passwordService.ts';

const originalFetch = globalThis.fetch;
const calls = [];
try {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, headers: init.headers, body: JSON.parse(init.body) });
    if (String(url).endsWith('/me/password/verify-code')) {
      return new Response(JSON.stringify({ ticket: '1800000000.signed-proof', expires_at: '2026-12-22T13:30:00Z', has_password: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ updated: true }), { status: 200 });
  };

  const verification = await verifyPasswordCode('session-token', ' 123456 ');
  assert.equal(verification.ticket, '1800000000.signed-proof');
  assert.equal(verification.has_password, true);
  assert.ok(calls[0].url.endsWith('/me/password/verify-code'));
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.get('Authorization'), 'Bearer session-token');
  assert.deepEqual(calls[0].body, { code: '123456' });

  await changePassword('session-token', verification.ticket, 'new-password-123', 'old-password-123');
  assert.ok(calls[1].url.endsWith('/me/password'));
  assert.equal(calls[1].method, 'PUT');
  assert.equal(calls[1].headers.get('Authorization'), 'Bearer session-token');
  assert.deepEqual(calls[1].body, {
    ticket: verification.ticket, password: 'new-password-123', old_password: 'old-password-123',
  });

  await changePassword('session-token', verification.ticket, 'new-password-123');
  assert.deepEqual(calls[2].body, { ticket: verification.ticket, password: 'new-password-123' });
  assert.equal(Object.hasOwn(calls[2].body, 'old_password'), false);
} finally {
  globalThis.fetch = originalFetch;
}
console.log('password change API tests passed');
