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
  const { items, dismiss, reopenKind, refresh } = useAnnouncements(enabled, versionCode);
  const selection = selectAnnouncement(items, { versionCode });
  const activeInfo = selection.status === 'ready' && selection.announcement.kind === 'software_update'
    ? selection.announcement.update : undefined;
  useEffect(() => {
    if (activeInfo) update.adoptUpdateInfo(activeInfo);
  }, [activeInfo?.version_code, activeInfo?.sha256]);

  const handledManualCheck = useRef(update.manualUpdateCheckSerial);
  useEffect(() => {
    if (update.manualUpdateCheckSerial === handledManualCheck.current) return;
    handledManualCheck.current = update.manualUpdateCheckSerial;
    if (!update.updateInfo || update.updateInfo.version_code <= versionCode) return;
    void refresh().then(fresh => {
      const source = fresh ?? items;
      if (source.some(item => item.kind === 'software_update')) reopenKind('software_update', source);
      else Alert.alert('发现新版本', `新版本 ${update.updateInfo?.version ?? ''} 已发布，请稍后重试。`);
    });
  }, [update.manualUpdateCheckSerial]);

  if (selection.status !== 'ready') return null;
  const { announcement } = selection;
  if (announcement.kind === 'software_update') {
    const info = announcement.update;
    if (!info || info.version_code <= versionCode) return null;
    return <AnnouncementModal
      announcement={announcement}
      onDismiss={() => dismiss(announcement.id)}
      update={{
        info,
        status: boundDownloadStatus(update.downloadStatus, info),
        plannedBytes: update.plannedDownloadBytes,
        onStart: () => { void update.downloadAppUpdate(info); },
        onPause: () => { void pauseUpdate(); },
        onInstall: () => { void update.installAppUpdate(); },
      }}
    />;
  }
  return <AnnouncementModal announcement={announcement} onDismiss={() => dismiss(announcement.id)} />;
}
