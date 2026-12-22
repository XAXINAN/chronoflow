import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { authorizeAvatarUpload, completeAvatarUpload, putAvatarBlob } from './avatarService';
import { normalizeAvatarMime } from './avatarPolicy';
import { prepareAvatar } from './avatarPreparation';
import { uploadPickedAvatar } from './avatarUpload';
import type { AvatarUploadTicket, PickedAvatar } from './avatarUpload';

export type { AvatarUploadTicket, PickedAvatar } from './avatarUpload';

/** 等比预处理原图，复用处理后的 Blob 申请授权和上传。 */
async function toPickedAvatar(asset: ImagePicker.ImagePickerAsset): Promise<PickedAvatar> {
  const mimeType = normalizeAvatarMime(asset.mimeType, asset.fileName);
  if (!mimeType) throw new Error('仅支持 JPEG、PNG 或 WebP 图片。');
  const context = ImageManipulator.manipulate(asset.uri);
  try {
    const original = await context.renderAsync();
    const width = original.width;
    const height = original.height;
    original.release();
    if (width < 1 || height < 1) throw new Error('无法识别图片尺寸，请换一张图片重试。');
    return await prepareAvatar(mimeType, async (maxEdge, outputType) => {
      context.reset();
      if (Math.max(width, height) > maxEdge) {
        context.resize(width >= height ? { width: maxEdge } : { height: maxEdge });
      }
      const image = await context.renderAsync();
      try {
        const result = await image.saveAsync({
          format: outputType === 'image/jpeg' ? SaveFormat.JPEG : SaveFormat.PNG,
          compress: 0.9,
        });
        return { uri: result.uri, blob: await (await fetch(result.uri)).blob() };
      } finally {
        image.release();
      }
    });
  } finally {
    context.release();
  }
}

/** 从手机相册选择图片并裁剪为方形。 */
export async function pickAvatarImage(): Promise<PickedAvatar | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('需要访问相册才能更换头像。');

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  return toPickedAvatar(result.assets[0]);
}

/** 拍照后裁剪为方形。 */
export async function captureAvatarImage(): Promise<PickedAvatar | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('需要相机权限才能拍照设置头像。');

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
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
  return uploadPickedAvatar(image, {
    read: async uri => (await fetch(uri)).blob(),
    authorize: (mimeType, size) => authorizeAvatarUpload(token, mimeType, size),
    put: (ticket, blob) => putAvatarBlob(ticket, blob),
    complete: id => completeAvatarUpload(token, id),
  });
}
