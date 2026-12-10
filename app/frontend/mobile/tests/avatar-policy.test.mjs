// 头像选择的大小判断（第 37 项）。
//
// 旧实现为了"看大小"先把整个文件读成 Blob，上传时又读一遍：
// 大图会造成不必要的内存峰值。这里锁定新的判定顺序：
//  1. 平台已给 fileSize → 直接判定，不读取文件；
//  2. 大小未知 → 才读取一次（得到的 Blob 会复用给上传）；
//  3. 0 / 负数 = 坏数据；超过上限提前拒绝；
//  4. MIME 缺失时按扩展名推断常见格式；不支持的格式明确返回 null。
import assert from 'node:assert/strict';
import {
  AVATAR_MAX_BYTES,
  classifyAvatarSize,
  formatMegabytes,
  mergeAvatarUrl,
  normalizeAvatarMime,
} from '../src/features/profile/avatarPolicy.ts';

assert.equal(AVATAR_MAX_BYTES, 10 * 1024 * 1024);

// 平台元信息已知：直接通过，不需要读取文件。
assert.deepEqual(classifyAvatarSize(1024), { status: 'ok', bytes: 1024 });
// 大小未知（Android 裁剪结果常见）：允许回退读取。
assert.deepEqual(classifyAvatarSize(undefined), { status: 'unknown' });
assert.deepEqual(classifyAvatarSize(null), { status: 'unknown' });
assert.deepEqual(classifyAvatarSize(Number.NaN), { status: 'unknown' });
// 0 / 负数属于坏数据，不能当成"未知"再去读一次大文件。
assert.deepEqual(classifyAvatarSize(0), { status: 'invalid', bytes: 0 });
assert.deepEqual(classifyAvatarSize(-5), { status: 'invalid', bytes: -5 });
// 超限提前拒绝。
assert.deepEqual(classifyAvatarSize(AVATAR_MAX_BYTES + 1), { status: 'too-large', bytes: AVATAR_MAX_BYTES + 1 });
assert.equal(classifyAvatarSize(AVATAR_MAX_BYTES).status, 'ok');
// 自定义上限（服务端票据 max_bytes 可能更小）。
assert.equal(classifyAvatarSize(2048, 1024).status, 'too-large');

// MIME：声明值优先，去掉参数。
assert.equal(normalizeAvatarMime('image/jpeg'), 'image/jpeg');
assert.equal(normalizeAvatarMime('IMAGE/PNG; charset=binary'), 'image/png');
assert.equal(normalizeAvatarMime('image/webp'), 'image/webp');
// 声明缺失或不可用时按扩展名推断。
assert.equal(normalizeAvatarMime(null, 'avatar.JPG'), 'image/jpeg');
assert.equal(normalizeAvatarMime('', 'photo.png'), 'image/png');
assert.equal(normalizeAvatarMime(undefined, 'crop.webp'), 'image/webp');
// 不支持的格式：明确拒绝（服务端只接受 JPEG/PNG/WebP）。
assert.equal(normalizeAvatarMime('image/gif'), null);
assert.equal(normalizeAvatarMime('image/heic', 'IMG_0001.HEIC'), null);
assert.equal(normalizeAvatarMime('application/octet-stream', 'file.bin'), null);
assert.equal(normalizeAvatarMime(null, null), null);

assert.equal(formatMegabytes(AVATAR_MAX_BYTES), '10 MB');
assert.equal(formatMegabytes(500), '1 MB');

console.log('avatar policy tests passed');
// 头像结果合并（第 72 项）：只写 avatar_url，且账号必须一致。
const original = { id: 7, nickname: '旧昵称', avatar_url: null, real_name_status: 'unverified' };
const refreshed = { ...original, nickname: '新昵称', real_name_status: 'verified' };

// 上传完成时资料已刷新：不能把昵称 / 实名状态回退到操作开始时的旧值。
const uploaded = mergeAvatarUrl(refreshed, 7, 'https://cdn.example/avatar.jpg');
assert.equal(uploaded.nickname, '新昵称');
assert.equal(uploaded.real_name_status, 'verified');
assert.equal(uploaded.avatar_url, 'https://cdn.example/avatar.jpg');
// 原始对象不被修改（React 状态更新语义）。
assert.equal(refreshed.avatar_url, null);

// 移除头像同样只改 avatar_url。
const removed = mergeAvatarUrl(refreshed, 7, null);
assert.equal(removed.avatar_url, null);
assert.equal(removed.nickname, '新昵称');

// 账号切换后迟到的结果不能写到新账号上。
const other = { id: 8, nickname: '另一个账号', avatar_url: null, real_name_status: 'unverified' };
assert.deepEqual(mergeAvatarUrl(other, 7, 'https://cdn.example/old.jpg'), other);
// 未登录（null）时安全返回。
assert.equal(mergeAvatarUrl(null, 7, 'https://cdn.example/x.jpg'), null);

console.log('avatar merge tests passed');

