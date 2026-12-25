import type { AppAnnouncement } from './announcementService';

export type AnnouncementSelection =
  | { status: 'ready'; announcement: AppAnnouncement }
  | { status: 'pending' }
  | { status: 'none' };

export function selectAnnouncement(
  items: AppAnnouncement[],
  context: { versionCode: number; updateChecked: boolean; updateInfo: { version_code: number } | null },
): AnnouncementSelection {
  for (const announcement of items) {
    if (announcement.kind !== 'software_update') {
      return { status: 'ready', announcement };
    }
    if (!context.updateChecked) return { status: 'pending' };
    if (context.updateInfo && context.updateInfo.version_code > context.versionCode) {
      return { status: 'ready', announcement };
    }
  }
  return { status: 'none' };
}
