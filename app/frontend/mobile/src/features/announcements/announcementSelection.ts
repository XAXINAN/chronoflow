import type { AnnouncementKind, AppAnnouncement } from './announcementService';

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

export function reopenAnnouncementsByKind(
  dismissed: ReadonlySet<number>,
  items: AppAnnouncement[],
  kind: AnnouncementKind,
): Set<number> {
  const next = new Set(dismissed);
  for (const item of items) {
    if (item.kind === kind) next.delete(item.id);
  }
  return next;
}
