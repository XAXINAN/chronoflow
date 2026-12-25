import React from 'react';
import { SoftwareUpdate } from './SoftwareUpdate';
import { pauseUpdate } from './softwareUpdateModule';
import { boundDownloadStatus } from './updateBinding';
import type { useAppUpdateController } from './useAppUpdateController';
import { AnnouncementModal } from '../announcements/AnnouncementModal';
import { useAnnouncements } from '../announcements/useAnnouncements';

type Props = {
  update: ReturnType<typeof useAppUpdateController>;
  enabled: boolean;
  versionCode: number;
};

/**
 * 应用级公告弹窗：挂在 AppContent 根层，加载页、错误页、登录页和主界面都能显示。
 * 软件更新是最高优先级的一种公告，普通公告复用同一个根层展示位置。
 */
export function AppUpdateDialog({ update, enabled, versionCode }: Props) {
  const { current: announcement, dismiss } = useAnnouncements(enabled, versionCode);
  const { updateInfo, downloadStatus, updateVisible, setUpdateVisible, plannedDownloadBytes, downloadAppUpdate } = update;
  // 更新公告优先于普通公告；同一时间只显示一个。
  if (updateVisible && updateInfo) {
    return <SoftwareUpdate
      visible
      info={updateInfo}
      status={boundDownloadStatus(downloadStatus, updateInfo)}
      plannedBytes={plannedDownloadBytes}
      onClose={() => setUpdateVisible(false)}
      onStart={() => void downloadAppUpdate()}
      onPause={() => void pauseUpdate()}
      onInstall={() => void update.installAppUpdate()}
    />;
  }
  return announcement ? <AnnouncementModal announcement={announcement} onDismiss={dismiss} /> : null;
}