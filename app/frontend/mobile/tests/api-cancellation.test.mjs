import assert from 'node:assert/strict';
import { api, ApiError, TIMEOUT_MESSAGE } from '../src/shared/services/api.ts';

const originalFetch = globalThis.fetch;
try {
  const alreadyCancelled = new AbortController();
  alreadyCancelled.abort();
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.signal.aborted, true);
    throw new DOMException('cancelled', 'AbortError');
  };
  await assert.rejects(api('/cancelled', 'token', { signal: alreadyCancelled.signal }), { name: 'AbortError' });

  globalThis.fetch = async (_url, init) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), { once: true });
    }),
  });
  await assert.rejects(api('/slow-body', 'token', { timeoutMs: 20 }), error =>
    error instanceof ApiError && error.isTimeout && error.message === TIMEOUT_MESSAGE);

  const duringBody = new AbortController();
  const request = api('/cancel-body', 'token', { signal: duringBody.signal });
  setTimeout(() => duringBody.abort(), 10);
  await assert.rejects(request, { name: 'AbortError' });
} finally {
  globalThis.fetch = originalFetch;
}
