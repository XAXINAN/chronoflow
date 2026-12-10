import * as ImagePicker from 'expo-image-picker';
import { api } from '../../shared/services/api';

export type AvatarUploadTicket = {
  upload_id: string;
  upload_url: string;
  method: 'PUT';
  headers: Record<string, string>;
  max_bytes: number;
};

export type PickedAvatar = { uri: string; mimeType: string; size: number; fileName?: string };

/**
 * 把 ImagePicker 结果转成上传所需的形式。
 * 服务端会严格校验上传字节数，而 asset.fileSize 在部分平台/裁切后为空，
 * 因此按 URI 读取真实字节数。
 */
async function toPickedAvatar(asset: ImagePicker.ImagePickerAsset): Promise<PickedAvatar> {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) throw new Error('仅支持 JPEG、PNG 或 WebP 图片。');

  const blob = await (await fetch(asset.uri)).blob();
  const size = blob.size;
  if (!size || size <= 0) throw new Error('无法读取图片大小，请换一张图片重试。');

  return { uri: asset.uri, mimeType, size, fileName: asset.fileName ?? undefined };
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
  });
  if (result.canceled || !result.assets?.length) return null;
  return toPickedAvatar(result.assets[0]);
}

/**
 * 三步上传：申请授权签名 → 直接 PUT 到 OSS → 通知服务端校验并绑定。
 * 服务端会转码为 512×512 JPEG 并返回新的读取地址。
 */
export async function uploadAvatar(token: string, image: { uri: string; mimeType: string; size: number }): Promise<string | null> {
  const ticket = await api<AvatarUploadTicket>('/auth/profile/avatar/upload-url', token, {
    method: 'POST',
    body: JSON.stringify({ content_type: image.mimeType, size_bytes: image.size }),
  });

  const blob = await (await fetch(image.uri)).blob();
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
