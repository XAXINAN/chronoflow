import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareAvatar } from '../src/features/profile/avatarPreparation.ts';
import { uploadPickedAvatar } from '../src/features/profile/avatarUpload.ts';

test('large image is progressively resized and transparent formats stay lossless', async () => {
  const attempts = [];
  const prepared = await prepareAvatar('image/webp', async (edge, mime) => {
    attempts.push([edge, mime]);
    return { uri: `file://${edge}`, blob: new Blob([new Uint8Array(edge === 1536 ? 5 * 1024 * 1024 + 1 : 20)]) };
  });
  assert.deepEqual(attempts, [[1536, 'image/png'], [1152, 'image/png']]);
  assert.equal(prepared.mimeType, 'image/png');
  assert.equal(prepared.size, 20);
});

test('upload authorization uses the same actual bytes that are sent', async () => {
  const bytes = new Blob(['actual']);
  const calls = [];
  const result = await uploadPickedAvatar({ uri: 'file://image', mimeType: 'image/jpeg', size: 999, blob: bytes }, {
    read: async () => { throw new Error('unexpected second read'); },
    authorize: async (type, size) => {
      calls.push(['authorize', type, size]);
      return { upload_id: 'id', upload_url: 'https://example.test', method: 'PUT', headers: {}, max_bytes: 100 };
    },
    put: async (_ticket, blob) => { assert.equal(blob, bytes); calls.push(['put']); return true; },
    complete: async id => { calls.push(['complete', id]); return 'avatar'; },
  });
  assert.equal(result, 'avatar');
  assert.deepEqual(calls, [['authorize', 'image/jpeg', bytes.size], ['put'], ['complete', 'id']]);
});

test('failed PUT does not complete an upload', async () => {
  let completed = false;
  await assert.rejects(uploadPickedAvatar({ uri: 'image', mimeType: 'image/jpeg', size: 1, blob: new Blob(['x']) }, {
    read: async () => { throw new Error('unexpected read'); },
    authorize: async () => ({ upload_id: 'id', upload_url: '', method: 'PUT', headers: {}, max_bytes: 100 }),
    put: async () => false,
    complete: async () => { completed = true; return null; },
  }), /头像上传失败/);
  assert.equal(completed, false);
});
