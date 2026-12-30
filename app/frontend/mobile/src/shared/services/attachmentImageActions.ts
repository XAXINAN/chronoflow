import { File, Paths } from 'expo-file-system';
import { PermissionsAndroid, Platform, Share } from 'react-native';
import { getNativeModule } from '../native/reactNative';
import { refreshAttachmentUrl } from './attachments';

function safeFileName(fileName: string, mimeType: string): string {
  const raw = (fileName || '').split(/[\\/]/).pop()?.trim() || `chronoflow-${Date.now()}`;
  const cleaned = raw.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_') || `chronoflow-${Date.now()}`;
  if (/\.[A-Za-z0-9]{1,6}$/.test(cleaned)) return cleaned;
  const mime = (mimeType || '').toLowerCase();
  const extension = mime.includes('png') ? '.png'
    : mime.includes('webp') ? '.webp'
      : mime.includes('gif') ? '.gif'
        : mime.includes('heic') || mime.includes('heif') ? '.heic'
          : '.jpg';
  return `${cleaned}${extension}`;
}

function normalizeImageMime(mimeType: string, fileName: string): string {
  if ((mimeType || '').toLowerCase().startsWith('image/')) return mimeType;
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

async function downloadToCache(uri: string): Promise<string> {
  const destination = new File(
    Paths.cache,
    `chronoflow-image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.img`,
  );
  const file = await File.downloadFileAsync(uri, destination, { idempotent: true });
  return file.uri;
}

async function localImageUri(uri: string, token: string | null, attachmentId?: number): Promise<string> {
  if (!/^https?:/i.test(uri)) return uri;
  try {
    return await downloadToCache(uri);
  } catch (error) {
    if (!token || attachmentId == null) throw error;
    return downloadToCache(await refreshAttachmentUrl(token, attachmentId));
  }
}

async function ensureLegacyStoragePermission(): Promise<void> {
  if (typeof Platform.Version !== 'number' || Platform.Version >= 29) return;
  const permission = PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE;
  if (await PermissionsAndroid.check(permission)) return;
  const result = await PermissionsAndroid.request(permission);
  if (result !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('需要存储权限才能保存图片。');
}

export async function saveAttachmentImage(
  uri: string,
  fileName: string,
  mimeType: string,
  token: string | null = null,
  attachmentId?: number,
): Promise<void> {
  const localUri = await localImageUri(uri, token, attachmentId);
  if (Platform.OS !== 'android') throw new Error('当前平台暂不支持保存到相册。');
  const native = getNativeModule('ChronoflowShare');
  if (!native?.saveImageToGallery) throw new Error('当前版本暂不支持保存图片，请更新应用。');
  await ensureLegacyStoragePermission();
  await native.saveImageToGallery(
    localUri,
    safeFileName(fileName, mimeType),
    normalizeImageMime(mimeType, fileName),
  );
}

export async function shareAttachmentImage(
  uri: string,
  fileName: string,
  mimeType: string,
  token: string | null = null,
  attachmentId?: number,
): Promise<void> {
  const localUri = await localImageUri(uri, token, attachmentId);
  if (Platform.OS === 'android') {
    const native = getNativeModule('ChronoflowShare');
    if (!native?.shareImage) throw new Error('当前版本暂不支持分享图片，请更新应用。');
    await native.shareImage(
      localUri,
      normalizeImageMime(mimeType, fileName),
      safeFileName(fileName, mimeType),
    );
    return;
  }
  await Share.share({ url: localUri });
}
