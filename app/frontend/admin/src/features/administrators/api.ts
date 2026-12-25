import { pageQuery, readPage } from '../../shared/domain/pagination';
import type { CreateAdminRequest, PageResponse, PlatformAdmin, PlatformAdminStatusRequest } from '../../shared/models/api';
import { api } from '../../shared/services/api';

export const ADMIN_PAGE_SIZE = 50;

export type AdminListParams = { page: number; size: number };

export async function listAdmins({ page, size }: AdminListParams): Promise<PageResponse<PlatformAdmin>> {
  const payload = await api.get<unknown>(`/platform/admins?${pageQuery(page, size)}`);
  return readPage<PlatformAdmin>(payload);
}

export function createAdmin(request: CreateAdminRequest): Promise<PlatformAdmin> {
  return api.post<PlatformAdmin>('/platform/admins', request);
}

export function changeAdminStatus(id: number, request: PlatformAdminStatusRequest): Promise<PlatformAdmin> {
  return api.patch<PlatformAdmin>(`/platform/admins/${id}/status`, request);
}
