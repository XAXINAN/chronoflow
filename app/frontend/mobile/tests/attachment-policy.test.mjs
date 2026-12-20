// 日程/待办附件规则：类型白名单、大小/数量上限、展示与提交映射。
import assert from 'node:assert/strict';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentIds,
  attachmentKind,
  attachmentIconName,
  attachmentLimitMessage,
  attachmentSizeMessage,
  attachmentTypeMessage,
  canAddAttachment,
  classifyAttachmentSize,
  createPendingAttachment,
  formatFileSize,
  isPendingAttachment,
  normalizeAttachmentMime,
  remainingAttachmentSlots,
} from '../src/shared/domain/attachments.ts';

assert.equal(ATTACHMENT_MAX_COUNT, 5);
assert.equal(ATTACHMENT_MAX_BYTES, 15 * 1024 * 1024);

// 已知 MIME 直接归一化。
assert.equal(normalizeAttachmentMime('Image/JPEG'), 'image/jpeg');
assert.equal(normalizeAttachmentMime('application/pdf'), 'application/pdf');
// Android 文档选择器常见：octet-stream 或缺失，按扩展名兜底。
assert.equal(normalizeAttachmentMime('application/octet-stream', '合同.PDF'), 'application/pdf');
assert.equal(normalizeAttachmentMime(undefined, 'sheet.xlsx'),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
// 不支持的类型不猜。
assert.equal(normalizeAttachmentMime('image/heic', 'photo.heic'), null);
assert.equal(normalizeAttachmentMime('image/svg+xml', 'icon.svg'), null);
assert.equal(normalizeAttachmentMime('text/html', 'page.html'), null);

assert.equal(attachmentKind('image/png'), 'image');
assert.equal(attachmentKind('application/pdf'), 'document');

// 大小：未知允许回退读取；0/负数属于坏数据；超过 15MB 提前拒绝。
assert.deepEqual(classifyAttachmentSize(1024), { status: 'ok', bytes: 1024 });
assert.deepEqual(classifyAttachmentSize(undefined), { status: 'unknown' });
assert.deepEqual(classifyAttachmentSize(0), { status: 'unknown' });
assert.deepEqual(classifyAttachmentSize(-1), { status: 'unknown' });
assert.deepEqual(classifyAttachmentSize(ATTACHMENT_MAX_BYTES + 1),
  { status: 'too-large', bytes: ATTACHMENT_MAX_BYTES + 1 });

assert.equal(formatFileSize(512), '512 B');
assert.equal(formatFileSize(2048), '2.0 KB');
assert.equal(formatFileSize(15 * 1024 * 1024), '15.0 MB');
assert.equal(formatFileSize(0), '0 B');

// 数量与提示。
assert.equal(canAddAttachment(4), true);
assert.equal(canAddAttachment(5), false);
assert.equal(remainingAttachmentSlots(0), 5);
assert.equal(remainingAttachmentSlots(3), 2);
assert.equal(remainingAttachmentSlots(9), 0);
assert.match(attachmentLimitMessage(), /5/);
assert.match(attachmentSizeMessage(), /15\.0 MB/);
assert.match(attachmentTypeMessage(), /PDF/);

// 提交顺序必须与草稿一致。
assert.deepEqual(attachmentIds([{ id: 9 }, { id: 3 }, { id: 7 }]), [9, 3, 7]);

// 分享图片先作为本地 pending 附件保留，提交时只能带已上传的附件 ID。
const pending = createPendingAttachment({
  uri: 'file:///cache/shared/shot.png',
  name: 'shot.png',
  mimeType: 'application/octet-stream',
  size: 123.9,
});
assert.equal(isPendingAttachment(pending), true);
assert.equal(pending.content_type, 'image/png');
assert.equal(pending.image, true);
assert.equal(pending.size_bytes, 123);
assert.match(pending.localId, /^pending-/);
assert.equal(isPendingAttachment({ id: 1, file_name: 'a.png', content_type: 'image/png', size_bytes: 1, image: true, url: null, created_at: '' }), false);
assert.match(attachmentDraftKey(pending), /^pending-/);
assert.equal(attachmentDraftKey({ id: 4 }), 'attachment-4');
assert.deepEqual(attachmentIds([pending, { id: 4 }]), [4]);

assert.equal(attachmentIconName('application/pdf', 'test.pdf'), 'file-pdf-box');
for (const name of ['test.doc', 'test.docx']) assert.equal(attachmentIconName('application/octet-stream', name), 'file-word-outline');
for (const name of ['test.xls', 'test.xlsx']) assert.equal(attachmentIconName('', name), 'file-excel-outline');
for (const name of ['test.ppt', 'test.pptx']) assert.equal(attachmentIconName('', name), 'file-powerpoint-outline');
assert.equal(attachmentIconName('text/plain', 'test.txt'), 'file-document-outline');
assert.equal(attachmentIconName('image/png', 'test.png'), 'image-outline');
