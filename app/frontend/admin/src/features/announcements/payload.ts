import type { AnnouncementKind, AnnouncementLevel, CreateAnnouncementInput } from './api';

export type AnnouncementForm = {
  kind: AnnouncementKind;
  title: string;
  body: string;
  level: AnnouncementLevel;
  dismissible: boolean;
  action_label: string;
  action_url: string;
  min_version_code: string;
  max_version_code: string;
};

export function buildAnnouncementPayload(form: AnnouncementForm): CreateAnnouncementInput {
  const isUpdate = form.kind === 'software_update';
  return {
    kind: form.kind,
    title: form.title.trim(),
    body: form.body.trim(),
    level: form.level,
    dismissible: form.dismissible,
    action_label: isUpdate ? '' : form.action_label.trim(),
    action_url: isUpdate ? '' : form.action_url.trim(),
    min_version_code: form.min_version_code ? Number(form.min_version_code) : null,
    max_version_code: form.max_version_code ? Number(form.max_version_code) : null,
  };
}
