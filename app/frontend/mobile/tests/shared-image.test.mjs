// 系统分享图片的载荷校验：只接受本地 file:// 图片，拒绝外部 URI 与非图片；24 小时过期。
import assert from 'node:assert/strict';
import {
  SHARE_INTENT_MAX_AGE_MS,
  isShareIntentExpired,
  parseSharedImagePayload,
} from '../src/shared/domain/sharedImage.ts';

const valid = {
  uri: 'file:///data/user/0/com.chronocloud.chronoflow/cache/shared/shot.png',
  name: 'Screenshot_2026-12-13.png',
  mimeType: 'image/png',
  size: 123456,
};
assert.deepEqual(parseSharedImagePayload(JSON.stringify(valid)), valid);

assert.equal(parseSharedImagePayload(null), null);
assert.equal(parseSharedImagePayload(''), null);
assert.equal(parseSharedImagePayload('not json'), null);
assert.equal(parseSharedImagePayload(JSON.stringify({ ...valid, uri: 'content://x/y' })), null);
assert.equal(parseSharedImagePayload(JSON.stringify({ ...valid, uri: 'https://x/y.png' })), null);
assert.equal(parseSharedImagePayload(JSON.stringify({ ...valid, mimeType: 'application/pdf' })), null);
assert.equal(parseSharedImagePayload(JSON.stringify({ ...valid, name: '   ' })), null);
assert.equal(parseSharedImagePayload(JSON.stringify({ ...valid, size: 0 })), null);
assert.equal(parseSharedImagePayload(JSON.stringify({ ...valid, size: 1.5 })), null);
assert.deepEqual(
  parseSharedImagePayload(JSON.stringify({ ...valid, name: '  shot.png  ' })),
  { ...valid, name: 'shot.png' },
);

// 接收时间透传；非数字忽略。
assert.deepEqual(
  parseSharedImagePayload(JSON.stringify({ ...valid, receivedAt: 1700000000000 })),
  { ...valid, receivedAt: 1700000000000 },
);
assert.deepEqual(parseSharedImagePayload(JSON.stringify({ ...valid, receivedAt: 'bad' })), valid);

const withRecognition = {
  ...valid,
  recognitionUri: 'file:///data/user/0/com.chronocloud.chronoflow/cache/shared/recognition-1.jpg',
  recognitionMimeType: 'image/jpeg',
  recognitionSize: 145678,
};
assert.deepEqual(parseSharedImagePayload(JSON.stringify(withRecognition)), withRecognition);
// 识别副本信息不合法时忽略即可，不能影响原图附件。
assert.deepEqual(
  parseSharedImagePayload(JSON.stringify({ ...valid, recognitionUri: 'content://bad', recognitionMimeType: 'image/gif', recognitionSize: -1 })),
  valid,
);

// 24 小时过期：超过视为过期，等于边界未过期，无接收时间不判过期。
const base = 1_000_000_000_000;
assert.equal(SHARE_INTENT_MAX_AGE_MS, 24 * 60 * 60_000);
assert.equal(isShareIntentExpired(base, base + SHARE_INTENT_MAX_AGE_MS), false);
assert.equal(isShareIntentExpired(base, base + SHARE_INTENT_MAX_AGE_MS + 1), true);
assert.equal(isShareIntentExpired(null), false);
assert.equal(isShareIntentExpired(undefined), false);
assert.equal(isShareIntentExpired(Number.NaN), false);

console.log('shared image tests passed');
