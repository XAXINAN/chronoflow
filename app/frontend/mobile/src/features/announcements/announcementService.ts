import { api } from '../../shared/services/api';
import type { UpdateInfo } from '../updates/updateStatus';

export type AnnouncementKind = 'notice' | 'software_update';

export type AppAnnouncement = {
  id: number;
  kind: AnnouncementKind;
  level: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  dismissible: boolean;
  action_label?: string | null;
  action_url?: string | null;
  update?: UpdateInfo;
};

type ApiAnnouncement = Omit<AppAnnouncement, 'kind'> & { kind?: string };

export async function getAnnouncements(versionCode: number): Promise<AppAnnouncement[]> {
  const items = await api<ApiAnnouncement[]>(`/app/announcements?platform=android&version_code=${versionCode}`, undefined, {
    headers: { 'Cache-Control': 'no-cache' },
  });
  if (!Array.isArray(items)) return [];
  return items.map(item => ({
    ...item,
    kind: item.kind === 'software_update' ? 'software_update' : 'notice',
  }));
}
