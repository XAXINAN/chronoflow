import type { UpdateInfo, UpdateStatus } from './updateStatus';

export type UpdateAnnouncementPresentation = {
  primaryAction: 'start' | 'pause' | 'install';
  primaryLabel: '下载更新' | '暂停下载' | '继续下载' | '重新下载' | '立即安装';
  secondaryLabel: '后台下载' | '稍后';
  progressText: string;
  percent: number;
  showProgress: boolean;
  error: string;
};

export function formatUpdateBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 MB';
  const megabytes = value / (1024 * 1024);
  return `${megabytes >= 100 ? Math.round(megabytes) : megabytes.toFixed(1)} MB`;
}

export function updateAnnouncementPresentation(
  info: UpdateInfo,
  status: UpdateStatus,
  plannedBytes: number,
): UpdateAnnouncementPresentation {
  const isIdle = status.state === 'idle';
  const isDownloading = status.state === 'downloading';
  const isPaused = status.state === 'paused';
  const isFailed = status.state === 'failed';
  const isComplete = status.state === 'complete';
  const startingTotal = plannedBytes > 0 ? plannedBytes : info.size_bytes;
  const transferTotal = isIdle ? startingTotal : (status.transferTotal || status.total || startingTotal);
  const usingDelta = transferTotal < info.size_bytes;
  const percent = isComplete ? 100 : transferTotal > 0 ? Math.min(100, Math.round((status.downloaded / transferTotal) * 100)) : 0;
  const progressText = isComplete
    ? '更新已准备好'
    : isIdle
      ? `预计下载 ${formatUpdateBytes(transferTotal)}${usingDelta ? '（差量更新）' : ''}`
      : `${formatUpdateBytes(status.downloaded)} / ${formatUpdateBytes(transferTotal)}（${percent}%）`;
  const primaryAction: UpdateAnnouncementPresentation['primaryAction'] = isComplete ? 'install' : isDownloading ? 'pause' : 'start';
  const primaryLabel: UpdateAnnouncementPresentation['primaryLabel'] = isComplete
    ? '立即安装'
    : isDownloading
      ? '暂停下载'
      : isPaused
        ? '继续下载'
        : isFailed
          ? '重新下载'
          : '下载更新';
  return {
    primaryAction,
    primaryLabel,
    secondaryLabel: isDownloading ? '后台下载' : '稍后',
    progressText,
    percent,
    showProgress: isDownloading || isPaused || isComplete,
    error: isFailed ? status.error : '',
  };
}
