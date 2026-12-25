import React from 'react';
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
  const { items, dismiss } = useAnnouncements(enabled, versionCode);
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
