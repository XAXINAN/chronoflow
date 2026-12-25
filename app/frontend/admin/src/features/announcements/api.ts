import { api } from '../../shared/services/api';

export type AnnouncementKind = 'notice' | 'software_update';
export type AnnouncementLevel = 'info' | 'warning' | 'critical';

export type AdminAnnouncement = {
  id: number;
  kind: AnnouncementKind;
  level: AnnouncementLevel;
  title: string;
  body: string;
  dismissible: boolean;
  action_label: string | null;
  action_url: string | null;
  min_version_code: number | null;
  max_version_code: number | null;
  active: boolean;
  created_at: string;
};

export type CreateAnnouncementInput = {
  kind: AnnouncementKind;
  title: string; body: string; level: AnnouncementLevel;
  dismissible: boolean; action_label: string; action_url: string;
  min_version_code: number | null; max_version_code: number | null;
};

export function listAnnouncements(): Promise<AdminAnnouncement[]> {
  return api.get<AdminAnnouncement[]>('/admin/announcements');
}

export async function createAnnouncement(input: CreateAnnouncementInput): Promise<{ id: number }> {
  return api.post<{ id: number }>('/admin/announcements', input);
}

export async function setAnnouncementActive(id: number, active: boolean): Promise<void> {
  await api.patch<unknown>(`/admin/announcements/${id}`, { active });
}
