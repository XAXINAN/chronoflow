import { api } from '../../shared/services/api';

export type AppAnnouncement = {
  id: number;
  level: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  dismissible: boolean;
  action_label?: string | null;
  action_url?: string | null;
};

export function getAnnouncements(versionCode: number): Promise<AppAnnouncement[]> {
  return api<AppAnnouncement[]>(`/app/announcements?platform=android&version_code=${versionCode}`, undefined, {
    headers: { 'Cache-Control': 'no-cache' },
  });
}
