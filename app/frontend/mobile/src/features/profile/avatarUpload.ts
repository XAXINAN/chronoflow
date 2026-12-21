import { AVATAR_MAX_BYTES, classifyAvatarSize, formatMegabytes } from './avatarPolicy';
import type { AvatarMime } from './avatarPolicy';

export type AvatarUploadTicket = {
  upload_id: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  max_bytes: number;
};

export type PickedAvatar = { uri: string; mimeType: AvatarMime; size: number; fileName?: string; blob?: Blob };

type UploadOperations = {
  read: (uri: string) => Promise<Blob>;
  authorize: (mimeType: AvatarMime, size: number) => Promise<AvatarUploadTicket>;
  put: (ticket: AvatarUploadTicket, blob: Blob) => Promise<boolean>;
  complete: (id: string) => Promise<string | null>;
};

/** Authorize exactly the bytes that will be uploaded, then send the same Blob. */
export async function uploadPickedAvatar(image: PickedAvatar, operations: UploadOperations): Promise<string | null> {
  const blob = image.blob ?? await operations.read(image.uri);
  const actual = classifyAvatarSize(blob.size);
  if (actual.status !== 'ok') {
    throw new Error(actual.status === 'too-large'
      ? `图片不能超过 ${formatMegabytes(AVATAR_MAX_BYTES)}，请重新选择。`
      : '无法读取图片大小，请换一张图片重试。');
  }
  const ticket = await operations.authorize(image.mimeType, actual.bytes);
  const ticketLimit = Number.isFinite(ticket.max_bytes) && ticket.max_bytes > 0 ? ticket.max_bytes : AVATAR_MAX_BYTES;
  if (actual.bytes > ticketLimit) throw new Error(`图片不能超过 ${formatMegabytes(ticketLimit)}，请重新选择。`);
  if (!await operations.put(ticket, blob)) throw new Error('头像上传失败，请稍后重试。');
  return operations.complete(ticket.upload_id);
}
