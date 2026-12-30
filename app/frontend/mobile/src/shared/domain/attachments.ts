/** 附件规则（纯函数，可单测）。 */

import type { AttachmentItem } from '../models/api';

export const ATTACHMENT_MAX_COUNT = 5;
export const ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;
export const GROUP_ATTACHMENT_MAX_TOTAL_BYTES = 50 * 1024 * 1024;

export type AttachmentSource = 'images' | 'camera' | 'documents';

export const ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
] as const;

/** 本地已选但尚未上传成功的附件；保存日程/待办前再补传。 */
export type PendingAttachment = {
  pending: true;
  localId: string;
  uri: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  image: boolean;
};

export type DraftAttachment = AttachmentItem | PendingAttachment;

let pendingAttachmentSequence = 0;

export function createPendingAttachment(input: {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}): PendingAttachment {
  pendingAttachmentSequence += 1;
  const contentType = normalizeAttachmentMime(input.mimeType, input.name) ?? input.mimeType.trim().toLowerCase();
  return {
    pending: true,
    localId: `pending-${Date.now()}-${pendingAttachmentSequence}`,
    uri: input.uri,
    file_name: input.name.trim() || `attachment-${Date.now()}`,
    content_type: contentType,
    size_bytes: Math.max(0, Math.floor(input.size)),
    image: contentType.startsWith('image/'),
  };
}

export function isPendingAttachment(item: DraftAttachment): item is PendingAttachment {
  return (item as Partial<PendingAttachment>).pending === true;
}

export function attachmentDraftKey(item: DraftAttachment): string {
  return isPendingAttachment(item) ? item.localId : `attachment-${item.id}`;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
};

const ALLOWED = new Set<string>(ATTACHMENT_MIME_TYPES);

function extensionOf(fileName: string | null | undefined): string | null {
  if (!fileName) return null;
  const index = fileName.lastIndexOf('.');
  if (index < 0 || index === fileName.length - 1) return null;
  return fileName.slice(index + 1).toLowerCase();
}

/**
 * 选择器在 Android 常返回 application/octet-stream 或缺失 MIME，因此按扩展名兜底。
 * 返回 null 表示不支持的类型（HEIC/SVG/HTML 等）。
 */
export function normalizeAttachmentMime(
  mimeType: string | null | undefined,
  fileName?: string | null,
): string | null {
  const normalized = mimeType?.trim().toLowerCase();
  if (normalized && ALLOWED.has(normalized)) return normalized;
  const extension = extensionOf(fileName);
  if (!extension) return null;
  return MIME_BY_EXTENSION[extension] ?? null;
}

/** 图标按实际文件格式区分，选择器未提供 MIME 时按文件扩展名兜底。 */
export function attachmentIconName(contentType: string, fileName: string): 'file-pdf-box' | 'file-word-outline' | 'file-excel-outline' | 'file-powerpoint-outline' | 'file-document-outline' | 'image-outline' {
  const mime = normalizeAttachmentMime(contentType, fileName);
  if (mime?.startsWith('image/')) return 'image-outline';
  if (mime === 'application/pdf') return 'file-pdf-box';
  if (mime === 'application/msword' || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'file-word-outline';
  if (mime === 'application/vnd.ms-excel' || mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return 'file-excel-outline';
  if (mime === 'application/vnd.ms-powerpoint' || mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return 'file-powerpoint-outline';
  return 'file-document-outline';
}

export function attachmentKind(contentType: string): 'image' | 'document' {
  return contentType.startsWith('image/') ? 'image' : 'document';
}

export function canAddAttachment(currentCount: number): boolean {
  return currentCount < ATTACHMENT_MAX_COUNT;
}

/** 剩余可选数量，用来设置选择器上限和提示。 */
export function remainingAttachmentSlots(currentCount: number): number {
  return Math.max(0, ATTACHMENT_MAX_COUNT - currentCount);
}

export type SizeCheck =
  | { status: 'ok'; bytes: number }
  | { status: 'too-large'; bytes: number }
  | { status: 'unknown' };

export function classifyAttachmentSize(
  size: number | null | undefined,
  maxBytes = ATTACHMENT_MAX_BYTES,
): SizeCheck {
  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) return { status: 'unknown' };
  const bytes = Math.floor(size);
  return bytes > maxBytes ? { status: 'too-large', bytes } : { status: 'ok', bytes };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentLimitMessage(): string {
  return `最多添加 ${ATTACHMENT_MAX_COUNT} 个附件。`;
}

export function attachmentSizeMessage(maxBytes = ATTACHMENT_MAX_BYTES): string {
  return `附件不能超过 ${formatFileSize(maxBytes)}，请重新选择。`;
}

export function attachmentTotalSizeMessage(maxBytes = GROUP_ATTACHMENT_MAX_TOTAL_BYTES): string {
  return `附件总大小不能超过 ${formatFileSize(maxBytes)}，请移除部分附件或选择更小的文件。`;
}

function validBytes(value: unknown): number {
  const bytes = Number(value);
  return Number.isFinite(bytes) && bytes > 0 ? Math.floor(bytes) : 0;
}

export function attachmentTotalBytes(items: readonly { size_bytes?: number }[]): number {
  return items.reduce((sum, item) => sum + validBytes(item.size_bytes), 0);
}

export function fitAttachmentsWithinBudget<T>(
  items: readonly T[],
  currentBytes: number,
  sizeOf: (item: T) => number | null | undefined,
  maxBytes: number,
): { accepted: T[]; skipped: number } {
  let used = Math.max(0, validBytes(currentBytes));
  const accepted: T[] = [];
  for (const item of items) {
    const size = validBytes(sizeOf(item));
    if (used + size > maxBytes) continue;
    used += size;
    accepted.push(item);
  }
  return { accepted, skipped: items.length - accepted.length };
}

export function attachmentTypeMessage(): string {
  return '仅支持 JPG/PNG/WebP 图片、PDF、Word、Excel、PowerPoint 或文本文件。';
}

/** 保存时按草稿顺序提交已上传附件 ID；本地待上传项不能混进请求。 */
export function attachmentIds(items: readonly (DraftAttachment | { id: number })[]): number[] {
  return items.flatMap(item => 'id' in item ? [item.id] : []);
}

/**
 * 编辑已有内容时，附件未变化则返回 undefined，让后端保留原有附件覆盖范围；
 * 新建时始终返回数组（包括空数组）。
 */
export function attachmentIdsForUpdate(
  items: readonly (DraftAttachment | { id: number })[],
  saved: readonly (DraftAttachment | { id: number })[] | undefined,
): number[] | undefined {
  const next = attachmentIds(items);
  if (!saved) return next;
  const current = attachmentIds(saved);
  return next.length === current.length && next.every((id, index) => id === current[index])
    ? undefined
    : next;
}
