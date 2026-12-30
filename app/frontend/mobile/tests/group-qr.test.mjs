// 群邀请二维码：校验尺寸、定位图案与固定载荷矩阵，防止编码回归。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { encodeQrCode } from '../src/features/groups/qrCode.ts';

function hashMatrix(matrix) {
  const rows = matrix.modules.map(row => row.map(dark => dark ? '1' : '0').join(''));
  return crypto.createHash('sha256').update(rows.join('\n')).digest('hex');
}

const invite = encodeQrCode('chronocloud://group/join?code=ABCD1234');
assert.equal(invite.version, 3);
assert.equal(invite.size, invite.version * 4 + 17);
assert.equal(invite.modules.length, invite.size);
assert.equal(invite.modules.every(row => row.length === invite.size), true);
assert.equal(
  hashMatrix(invite),
  'd58e31abafca730ad857d2767f02878517b0ec4c81c32001b64dff019de17f47',
);

// 左上/右上/左下三个定位图案的外框与中心必须固定。
for (const [originX, originY] of [[0, 0], [invite.size - 7, 0], [0, invite.size - 7]]) {
  assert.equal(invite.modules[originY][originX], true);
  assert.equal(invite.modules[originY][originX + 6], true);
  assert.equal(invite.modules[originY + 6][originX], true);
  assert.equal(invite.modules[originY + 1][originX + 1], false);
  assert.equal(invite.modules[originY + 3][originX + 3], true);
}

assert.deepEqual(encodeQrCode('chronocloud://group/join?code=ABCD1234'), invite);

const alternate = encodeQrCode('chronocloud://group/join?code=Z9Y8X7W6');
assert.equal(alternate.version, 3);
assert.equal(
  hashMatrix(alternate),
  'f3c29723ad96bef55597e9498f0a9f43f7c2781d62a005f9374a5e090019388b',
);
assert.notEqual(hashMatrix(alternate), hashMatrix(invite));

assert.throws(() => encodeQrCode('a'.repeat(1000)), /二维码内容过长/);
