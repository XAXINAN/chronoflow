import { api, uploadToPresignedUrl } from '../../shared/services/api';
import type { AvatarUploadTicket } from './avatarUpload';

export function authorizeAvatarUpload(token: string, mimeType: string, size: number): Promise<AvatarUploadTicket> {
  return api<AvatarUploadTicket>('/auth/profile/avatar/upload-url', token, {
    method: 'POST',
    body: JSON.stringify({ content_type: mimeType, size_bytes: size }),
  });
}

export function putAvatarBlob(ticket: AvatarUploadTicket, blob: Blob): Promise<boolean> {
  return uploadToPresignedUrl(ticket.upload_url, ticket.method, ticket.headers, blob);
}

export async function completeAvatarUpload(token: string, uploadId: string): Promise<string | null> {
  const result = await api<{ avatar_url: string | null }>('/auth/profile/avatar/complete', token, {
    method: 'POST',
    body: JSON.stringify({ upload_id: uploadId }),
  });
  return result.avatar_url;
}

export async function deleteAvatarRemote(token: string): Promise<void> {
  await api('/auth/profile/avatar', token, { method: 'DELETE' });
}
