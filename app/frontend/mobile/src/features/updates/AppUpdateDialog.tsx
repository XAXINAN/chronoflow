import React from 'react';
import { SoftwareUpdate } from './SoftwareUpdate';
import { pauseUpdate } from './softwareUpdateModule';
import { boundDownloadStatus } from './updateBinding';
import type { useAppUpdateController } from './useAppUpdateController';

type Props = {
  update: ReturnType<typeof useAppUpdateController>;
};

/**
 * 应用级更新弹窗：必须挂在 AppContent 的根层，保证加载页、错误页、登录页
 * 和登录后的主界面都能显示，不能只依赖登录后的 AppModalHost。
 */
export function AppUpdateDialog({ update }: Props) {
  const { updateInfo, downloadStatus, updateVisible, setUpdateVisible, plannedDownloadBytes, downloadAppUpdate, installAppUpdate } = update;
  return <SoftwareUpdate
    visible={updateVisible}
    info={updateInfo}
    status={boundDownloadStatus(downloadStatus, updateInfo)}
    plannedBytes={plannedDownloadBytes}
    onClose={() => setUpdateVisible(false)}
    onStart={() => void downloadAppUpdate()}
    onPause={() => void pauseUpdate()}
    onInstall={() => void installAppUpdate()}
  />;
}
