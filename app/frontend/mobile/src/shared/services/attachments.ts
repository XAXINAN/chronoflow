import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import type { AttachmentItem } from '../models/api';
import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_COUNT,
  ATTACHMENT_MIME_TYPES,
  attachmentSizeMessage,
  attachmentLimitMessage,
  attachmentTypeMessage,
  classifyAttachmentSize,
  isPendingAttachment,
  normalizeAttachmentMime,
} from '../domain/attachments';
import type { DraftAttachment, PendingAttachment } from '../domain/attachments';
import { API_URL, api, ApiError, mergeAbortSignals } from './api';

export const ATTACHMENT_UPLOAD_TIMEOUT_MS = 120_000;

export type PickedAttachment = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  blob?: Blob;
};

type UploadTicket = {
  upload_id: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expires_at: string;
  max_bytes: number;
};

export type AttachmentUploadResult = {
  added: AttachmentItem[];
  failures: { name: string; message: string }[];
};

export type PendingAttachmentUploadResult = {
  attachments: DraftAttachment[];
  complete: boolean;
  failures: { name: string; message: string }[];
};

const READ_FAILED = '无法读取文件大小，请重新选择。';

async function blobFor(picked: PickedAttachment): Promise<Blob> {
  if (picked.blob) return picked.blob;
  return (await fetch(picked.uri)).blob();
}

async function toPicked(
  uri: string,
  name: string,
  rawMime: string | null | undefined,
  declaredSize: number | null | undefined,
): Promise<PickedAttachment> {
  const mimeType = normalizeAttachmentMime(rawMime, name);
  if (!mimeType) throw new Error(attachmentTypeMessage());
  const declared = classifyAttachmentSize(declaredSize);
  if (declared.status === 'too-large') throw new Error(attachmentSizeMessage());
  if (declared.status === 'ok') {
    return { uri, name: name || `attachment-${Date.now()}`, mimeType, size: declared.bytes };
  }
  const blob = await blobFor({ uri, name, mimeType, size: 0 });
  const measured = classifyAttachmentSize(blob.size);
  if (measured.status === 'too-large') throw new Error(attachmentSizeMessage());
  if (measured.status !== 'ok') throw new Error(READ_FAILED);
  return { uri, name: name || `attachment-${Date.now()}`, mimeType, size: measured.bytes, blob };
}

export async function pickAttachmentImages(remaining: number): Promise<PickedAttachment[]> {
  if (remaining <= 0) return [];
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('需要访问相册才能添加图片附件。');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: remaining > 1,
    selectionLimit: Math.min(remaining, ATTACHMENT_MAX_COUNT),
    quality: 0.8,
    exif: false,
    // iOS 可能返回 HEIC；Compatible 会转成 JPEG，服务端白名单不接受 HEIC。
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return [];
  const picked: PickedAttachment[] = [];
  for (const asset of result.assets.slice(0, remaining)) {
    picked.push(await toPicked(
      asset.uri,
      asset.fileName ?? `photo-${Date.now()}.jpg`,
      asset.mimeType,
      asset.fileSize,
    ));
  }
  return picked;
}

export async function captureAttachmentPhoto(): Promise<PickedAttachment | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('需要相机权限才能拍摄附件照片。');
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.8,
    exif: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return toPicked(asset.uri, asset.fileName ?? `photo-${Date.now()}.jpg`, asset.mimeType, asset.fileSize);
}

export async function pickAttachmentDocuments(remaining: number): Promise<PickedAttachment[]> {
  if (remaining <= 0) return [];
  const result = await DocumentPicker.getDocumentAsync({
    type: [...ATTACHMENT_MIME_TYPES],
    multiple: remaining > 1,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];
  if (result.assets.length > remaining) throw new Error(attachmentLimitMessage());
  const picked: PickedAttachment[] = [];
  for (const asset of result.assets) {
    // Android 常把 Office 文件标成 application/octet-stream；按扩展名兜底。
    picked.push(await toPicked(asset.uri, asset.name, asset.mimeType, asset.size));
  }
  return picked;
}

/**
 * 三步上传：申请签名 → 直传 OSS staging → 服务端校验并登记。
 * 失败信息保留在结果里，不阻断同一批的其他文件。
 */
export async function uploadAttachment(token: string, picked: PickedAttachment, signal?: AbortSignal): Promise<AttachmentItem> {
  const blob = await blobFor(picked);
  const measured = classifyAttachmentSize(blob.size);
  if (measured.status === 'too-large') throw new Error(attachmentSizeMessage());
  if (measured.status !== 'ok') throw new Error(READ_FAILED);

  const ticket = await api<UploadTicket>('/attachments/upload-url', token, {
    method: 'POST',
    body: JSON.stringify({
      file_name: picked.name,
      content_type: picked.mimeType,
      size_bytes: measured.bytes,
    }),
  });
  const limit = Number.isFinite(ticket.max_bytes) && ticket.max_bytes > 0
    ? ticket.max_bytes
    : ATTACHMENT_MAX_BYTES;
  if (measured.bytes > limit) throw new Error(attachmentSizeMessage(limit));

  const merged = mergeAbortSignals(ATTACHMENT_UPLOAD_TIMEOUT_MS, signal);
  try {
    const put = await fetch(ticket.upload_url, {
      method: ticket.method,
      headers: ticket.headers,
      body: blob,
      signal: merged.signal,
    });
    if (!put.ok) throw new Error('附件上传失败，请检查网络后重试。');
  } catch (error) {
    if (merged.timedOut()) {
      throw new Error('附件上传超时，请检查网络后重试。');
    }
    throw error;
  } finally {
    merged.cleanup();
  }

  return api<AttachmentItem>('/attachments/complete', token, {
    method: 'POST',
    body: JSON.stringify({ upload_id: ticket.upload_id }),
  });
}

export async function uploadPickedAttachments(
  token: string,
  picked: PickedAttachment[],
  onProgress?: (current: number, total: number) => void,
  signal?: AbortSignal,
): Promise<AttachmentUploadResult> {
  const added: AttachmentItem[] = [];
  const failures: { name: string; message: string }[] = [];
  for (let index = 0; index < picked.length; index += 1) {
    onProgress?.(index + 1, picked.length);
    try {
      added.push(await uploadAttachment(token, picked[index], signal));
    } catch (error) {
      failures.push({
        name: picked[index].name,
        message: attachmentErrorMessage(error),
      });
    }
  }
  return { added, failures };
}

/** 保存前把本地待上传附件逐个补传；成功的替换成服务端附件，失败的继续留在草稿里。 */
export async function uploadPendingAttachments(
  token: string,
  items: readonly DraftAttachment[],
  onProgress?: (current: number, total: number) => void,
  signal?: AbortSignal,
): Promise<PendingAttachmentUploadResult> {
  const pending = items.filter(isPendingAttachment);
  if (!pending.length) return { attachments: [...items], complete: true, failures: [] };

  const uploaded = new Map<string, AttachmentItem>();
  const failures: { name: string; message: string }[] = [];
  for (let index = 0; index < pending.length; index += 1) {
    const item = pending[index];
    onProgress?.(index + 1, pending.length);
    try {
      uploaded.set(item.localId, await uploadAttachment(token, pendingAttachmentToPicked(item), signal));
    } catch (error) {
      failures.push({ name: item.file_name, message: attachmentErrorMessage(error) });
    }
  }

  const attachments: DraftAttachment[] = [];
  for (const item of items) {
    if (!isPendingAttachment(item)) {
      attachments.push(item);
      continue;
    }
    const ready = uploaded.get(item.localId);
    attachments.push(ready ?? item);
  }
  return { attachments, complete: failures.length === 0, failures };
}

function pendingAttachmentToPicked(item: PendingAttachment): PickedAttachment {
  return {
    uri: item.uri,
    name: item.file_name,
    mimeType: item.content_type,
    size: item.size_bytes,
  };
}

/** 旧后端没有附件接口时返回 404；区分提示，避免误报“内容已删除”。 */
export function attachmentErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) {
    return '当前版本暂不支持附件，请更新应用。';
  }
  return error instanceof Error && error.message
    ? error.message
    : '附件操作失败，请稍后重试。';
}

/** 取消编辑时尽力清掉刚上传、尚未绑定的附件；已绑定的返回 409，忽略即可。 */
export async function deleteUnboundAttachment(token: string, id: number): Promise<void> {
  try {
    await api(`/attachments/${id}`, token, { method: 'DELETE' });
  } catch {
    // 已绑定或网络失败：保存时的附件集合替换和清理任务会兜底。
  }
}

type AttachmentLinks = {
  url: string | null;
  expires_at: string;
  /** PDF/文本的站内 inline 预览路径；Office 不返回。 */
  preview_path?: string | null;
};

async function fetchAttachmentLinks(token: string, id: number): Promise<AttachmentLinks> {
  return api<AttachmentLinks>(`/attachments/${id}/url`, token);
}

export async function refreshAttachmentUrl(token: string, id: number): Promise<string> {
  const response = await fetchAttachmentLinks(token, id);
  if (!response.url) throw new Error('附件地址暂时不可用，请稍后重试。');
  return response.url;
}

/**
 * PDF/文本优先走站内预览代理（浏览器内联打开）；Office 仍使用 OSS 下载地址
 * 交给系统应用。OSS 默认域名强制下载，无法直接 inline。
 */
export async function openAttachmentDocument(token: string, item: AttachmentItem): Promise<void> {
  let links: AttachmentLinks | null = null;
  try {
    links = await fetchAttachmentLinks(token, item.id);
  } catch (error) {
    if (!item.url) throw error;
  }
  const previewable = item.content_type === 'application/pdf' || item.content_type === 'text/plain';
  if (previewable && links?.preview_path) {
    await Linking.openURL(`${API_URL}${links.preview_path}`);
    return;
  }
  const url = links?.url ?? item.url;
  if (!url) throw new Error('附件地址暂时不可用，请稍后重试。');
  await Linking.openURL(url);
}
