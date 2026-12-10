import * as ImagePicker from 'expo-image-picker';
import { api } from '../../shared/services/api';
import { AVATAR_MAX_BYTES, classifyAvatarSize, formatMegabytes, normalizeAvatarMime } from './avatarPolicy';
import type { AvatarMime } from './avatarPolicy';

export type AvatarUploadTicket = {
  upload_id: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  max_bytes: number;
};

/** blob 只在"平台没有给出 fileSize"时出现，并复用给上传，避免同一文件读取两次。 */
export type PickedAvatar = { uri: string; mimeType: AvatarMime; size: number; fileName?: string; blob?: Blob };

const TOO_LARGE = `图片不能超过 ${formatMegabytes(AVATAR_MAX_BYTES)}，请重新选择。`;

/**
 * 把 ImagePicker 结果转成上传所需的形式。
 *
 * 优先使用平台给出的 `asset.fileSize`（裁剪后仍然可用），此时完全不读取文件内容；
 * 只有大小缺失时才读取一次 Blob，并把该 Blob 留给上传阶段复用。
 */
async function toPickedAvatar(asset: ImagePicker.ImagePickerAsset): Promise<PickedAvatar> {
  const mimeType = normalizeAvatarMime(asset.mimeType, asset.fileName);
  if (!mimeType) throw new Error('仅支持 JPEG、PNG 或 WebP 图片。');

  const metadata = classifyAvatarSize(asset.fileSize);
  if (metadata.status === 'too-large') throw new Error(TOO_LARGE);
  if (metadata.status === 'ok') {
    return { uri: asset.uri, mimeType, size: metadata.bytes, fileName: asset.fileName ?? undefined };
  }

  const blob = await (await fetch(asset.uri)).blob();
  const actual = classifyAvatarSize(blob.size);
  if (actual.status === 'too-large') throw new Error(TOO_LARGE);
  if (actual.status !== 'ok') throw new Error('无法读取图片大小，请换一张图片重试。');
  return { uri: asset.uri, mimeType, size: actual.bytes, fileName: asset.fileName ?? undefined, blob };
}

/** 从手机相册选择一张图片，在系统裁剪界面按 1:1 裁切。 */
export async function pickAvatarImage(): Promise<PickedAvatar | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('需要访问相册才能更换头像。');

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
    exif: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  return toPickedAvatar(result.assets[0]);
}

/** 直接拍照，拍摄后同样进入 1:1 裁剪。 */
export async function captureAvatarImage(): Promise<PickedAvatar | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('需要相机权限才能拍照设置头像。');

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.9,
    exif: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  return toPickedAvatar(result.assets[0]);
}

/**
 * 三步上传：申请授权签名 → 直接 PUT 到 OSS → 通知服务端校验并绑定。
 * 服务端会转码为 512×512 JPEG 并返回新的读取地址。
 */
export async function uploadAvatar(token: string, image: PickedAvatar): Promise<string | null> {
  const ticket = await api<AvatarUploadTicket>('/auth/profile/avatar/upload-url', token, {
    method: 'POST',
    body: JSON.stringify({ content_type: image.mimeType, size_bytes: image.size }),
  });
  const ticketLimit = Number.isFinite(ticket.max_bytes) && ticket.max_bytes > 0 ? ticket.max_bytes : AVATAR_MAX_BYTES;
  if (image.size > ticketLimit) throw new Error(`图片不能超过 ${formatMegabytes(ticketLimit)}，请重新选择。`);

  // 有现成的 Blob 就复用；否则在真正上传时才读取一次。
  const blob = image.blob ?? await (await fetch(image.uri)).blob();
  const actual = classifyAvatarSize(blob.size, ticketLimit);
  if (actual.status !== 'ok') throw new Error(actual.status === 'too-large' ? `图片不能超过 ${formatMegabytes(ticketLimit)}，请重新选择。` : '无法读取图片大小，请换一张图片重试。');

  const put = await fetch(ticket.upload_url, { method: ticket.method, headers: ticket.headers, body: blob });
  if (!put.ok) throw new Error('头像上传失败，请稍后重试。');

  const done = await api<{ avatar_url: string | null }>('/auth/profile/avatar/complete', token, {
    method: 'POST',
    body: JSON.stringify({ upload_id: ticket.upload_id }),
  });
  return done.avatar_url;
}

/** 删除头像，回退到默认头像。 */
export async function removeAvatar(token: string): Promise<void> {
  await api('/auth/profile/avatar', token, { method: 'DELETE' });
}
