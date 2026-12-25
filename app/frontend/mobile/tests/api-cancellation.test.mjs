import assert from 'node:assert/strict';
import { api, ApiError, TIMEOUT_MESSAGE, mergeAbortSignals, uploadToPresignedUrl } from '../src/shared/services/api.ts';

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

  // 合并 helper：外部已取消时，合并出的 signal 立即中止；cleanup 不抛错。
  const mergedCancel = mergeAbortSignals(60_000, alreadyCancelled.signal);
  assert.equal(mergedCancel.signal.aborted, true);
  mergedCancel.cleanup();

  // 上传 helper：外部 signal 取消时返回 false（不抛错），且 signal 透传给 fetch。
  const cancelUpload = new AbortController();
  cancelUpload.abort();
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.signal.aborted, true);
    throw new DOMException('cancelled', 'AbortError');
  };
  assert.equal(await uploadToPresignedUrl('https://example.com/put', 'PUT', {}, new Blob(['x']), 120_000, cancelUpload.signal), false);

  // 上传成功路径：200 → true。
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.signal.aborted, false);
    return { ok: true };
  };
  assert.equal(await uploadToPresignedUrl('https://example.com/put', 'PUT', {}, new Blob(['x'])), true);
} finally {
  globalThis.fetch = originalFetch;
}
