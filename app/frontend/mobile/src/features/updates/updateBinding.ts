import { emptyUpdateStatus } from './updateStatus';
import type { UpdateInfo, UpdateStatus } from './updateStatus';

/**
 * 下载状态与版本元数据的绑定（纯函数，第 51 项）。
 *
 * 原生下载状态里只有 url / hash / size，没有版本号；如果只凭 `state === 'complete'`
 * 就显示"立即安装"，服务端发布新版本后会把旧安装包标在新版本号下。
 * 因此展示和安装前都必须校验这三项与当前 `UpdateInfo` 完全一致。
 */
export function matchesUpdateInfo(status: UpdateStatus, info: UpdateInfo | null | undefined): boolean {
  if (!info) return false;
  return status.state === 'complete'
    && status.hash === info.sha256
    && status.url === info.download_url
    && status.total === info.size_bytes;
}

/** 展示用：不匹配当前版本元数据时回退为空状态，绝不展示"可安装"。 */
export function boundDownloadStatus(status: UpdateStatus, info: UpdateInfo | null | undefined): UpdateStatus {
  if (!info) return status;
  const bound = status.hash === info.sha256
    && status.url === info.download_url
    && status.total === info.size_bytes;
  return bound ? status : emptyUpdateStatus;
}

/** 安装边界：只有与当前版本元数据完全匹配的已下载安装包才允许安装。 */
export function canInstall(status: UpdateStatus, info: UpdateInfo | null | undefined): boolean {
  return matchesUpdateInfo(status, info);
}
