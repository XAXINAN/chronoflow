import { getAnnouncements } from '../announcements/announcementService';
import type { UpdateInfo } from './updateStatus';

/** 检查更新走统一的 api 出口（超时、错误分类、环境配置由 shared/services 负责）。 */
export async function getUpdateInfo(versionCode: number): Promise<UpdateInfo | null> {
  const items = await getAnnouncements(versionCode);
  const info = items.find(item => item.kind === 'software_update' && item.update)?.update;
  if (!info) return null;
  if (info.platform !== 'android'
    || typeof info.version !== 'string'
    || typeof info.notes !== 'string'
    || !Number.isSafeInteger(info.version_code)
    || info.version_code < 1
    || !/^https:\/\/chronocloud\.top\/downloads\/[^?#]+\.apk$/.test(info.download_url)
    || !/^[0-9a-f]{64}$/.test(info.sha256)
    || !Number.isSafeInteger(info.size_bytes)
    || info.size_bytes < 1
    || info.size_bytes > 500_000_000) throw new Error('更新信息无效');
  return info;
}
