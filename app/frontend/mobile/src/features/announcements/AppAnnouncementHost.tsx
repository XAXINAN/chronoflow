import React, { useEffect, useRef } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import { AnnouncementModal } from './AnnouncementModal';
import { selectAnnouncement } from './announcementSelection';
import { useAnnouncements } from './useAnnouncements';
import { boundDownloadStatus } from '../updates/updateBinding';
import { pauseUpdate } from '../updates/softwareUpdateModule';
import type { useAppUpdateController } from '../updates/useAppUpdateController';

type Props = {
  update: ReturnType<typeof useAppUpdateController>;
  enabled: boolean;
  versionCode: number;
};

/** 唯一全局公告宿主：普通公告与内置的软件更新公告共用同一个弹窗。 */
export function AppAnnouncementHost({ update, enabled, versionCode }: Props) {
  const Alert = useAppDialog();
  const { items, dismiss, reopenKind, hasKind } = useAnnouncements(enabled, versionCode);
  const handledManualCheck = useRef(update.manualUpdateCheckSerial);
  useEffect(() => {
    if (update.manualUpdateCheckSerial === handledManualCheck.current) return;
    handledManualCheck.current = update.manualUpdateCheckSerial;
    if (!update.updateInfo || update.updateInfo.version_code <= versionCode) return;
    if (hasKind('software_update')) reopenKind('software_update');
    else Alert.alert('发现新版本', `发现新版本 ${update.updateInfo.version}，请稍后查看应用内更新公告。`);
  }, [update.manualUpdateCheckSerial, update.updateInfo, versionCode, Alert, hasKind, reopenKind]);
  const selection = selectAnnouncement(items, {
    versionCode, updateChecked: update.updateChecked, updateInfo: update.updateInfo,
  });
  if (selection.status !== 'ready') return null;
  const { announcement } = selection;
  if (announcement.kind === 'software_update') {
    const info = update.updateInfo;
    if (!info || info.version_code <= versionCode) return null;
    return <AnnouncementModal
      announcement={announcement}
      onDismiss={() => dismiss(announcement.id)}
      update={{
        info,
        status: boundDownloadStatus(update.downloadStatus, info),
        plannedBytes: update.plannedDownloadBytes,
        onStart: () => { void update.downloadAppUpdate(); },
        onPause: () => { void pauseUpdate(); },
        onInstall: () => { void update.installAppUpdate(); },
      }}
    />;
  }
  return <AnnouncementModal announcement={announcement} onDismiss={() => dismiss(announcement.id)} />;
}
