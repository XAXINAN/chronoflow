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


export type AdminAppVersion = {
  version_code: number;
  version: string;
  disabled: boolean;
  disabled_at: string | null;
  updated_at: string;
  latest: boolean;
  supported: boolean;
};

export function listAppVersions(): Promise<AdminAppVersion[]> {
  return api.get<AdminAppVersion[]>('/admin/app-versions');
}

export async function setAppVersionDisabled(versionCode: number, disabled: boolean): Promise<void> {
  await api.patch<unknown>(`/admin/app-versions/${versionCode}`, { disabled });
}
