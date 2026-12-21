import { readList } from '../../shared/domain/pagination';
import type { CreateAdminRequest, PageResponse, PlatformAdmin, PlatformAdminStatusRequest } from '../../shared/models/api';
import { api } from '../../shared/services/api';

/** 管理员列表接口一次性返回全部行，不分页。 */
export const ADMIN_LIST_PAGE_SIZE = Number.MAX_SAFE_INTEGER;

export async function listAdmins(): Promise<PageResponse<PlatformAdmin>> {
  const rows = readList<PlatformAdmin>(await api.get<unknown>('/platform/admins'));
  return { total: rows.length, items: rows };
}

export function createAdmin(request: CreateAdminRequest): Promise<PlatformAdmin> {
  return api.post<PlatformAdmin>('/platform/admins', request);
}

export function changeAdminStatus(id: number, request: PlatformAdminStatusRequest): Promise<PlatformAdmin> {
  return api.patch<PlatformAdmin>(`/platform/admins/${id}/status`, request);
}
