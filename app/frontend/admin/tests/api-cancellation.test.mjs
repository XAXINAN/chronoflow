import assert from 'node:assert/strict';
import { request, api, setTokenProvider, setUnauthorizedHandler, AdminApiError, TIMEOUT_MESSAGE } from '../src/shared/services/api.ts';

const originalFetch = globalThis.fetch;
try {
  const alreadyCancelled = new AbortController();
  alreadyCancelled.abort();
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.signal.aborted, true);
    throw new DOMException('cancelled', 'AbortError');
  };
  await assert.rejects(request('/cancelled', { signal: alreadyCancelled.signal }), { name: 'AbortError' });

  globalThis.fetch = async (_url, init) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), { once: true });
    }),
  });
  await assert.rejects(request('/slow-body', { timeoutMs: 20 }), error =>
    error instanceof AdminApiError && error.isTimeout && error.message === TIMEOUT_MESSAGE);

  const duringBody = new AbortController();
  const pending = request('/cancel-body', { signal: duringBody.signal });
  setTimeout(() => duringBody.abort(), 10);
  await assert.rejects(pending, { name: 'AbortError' });

  globalThis.fetch = async () => new Response('<html>Payload Too Large</html>', { status: 413 });
  await assert.rejects(request('/upload'), error =>
    error instanceof AdminApiError && error.status === 413 && error.message === '上传内容过大，请检查文件大小限制');

  setTokenProvider(() => 'existing-session');
  let unauthorized = false;
  setUnauthorizedHandler(() => { unauthorized = true; });
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.headers.get('Authorization'), null);
    return new Response('{}', { status: 401 });
  };
  await assert.rejects(api.post('/admin/login', {}, ''), error => error instanceof AdminApiError && error.status === 401);
  assert.equal(unauthorized, false);
  globalThis.fetch = async () => new Response('null', { status: 401 });
  await assert.rejects(api.get('/admin/me', 'existing-session'), error => error instanceof AdminApiError && error.status === 401);
  assert.equal(unauthorized, true);
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.headers.get('X-Trace'), 'trace-id');
    assert.equal(init.headers.get('Authorization'), 'Bearer existing-session');
    return new Response('{}');
  };
  await request('/headers', { headers: new Headers({ 'X-Trace': 'trace-id', Authorization: 'Bearer wrong' }) });
} finally {
  setTokenProvider(() => '');
  setUnauthorizedHandler(null);
  globalThis.fetch = originalFetch;
}
