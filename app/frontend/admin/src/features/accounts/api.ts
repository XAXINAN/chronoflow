import { pageQuery, readPage } from '../../shared/domain/pagination';
import type { AccountStatusRequest, PageResponse, PlatformAccount, PlatformAccountDetail } from '../../shared/models/api';
import { api } from '../../shared/services/api';

export const ACCOUNT_PAGE_SIZE = 50;

export type AccountStatusFilter = 'all' | 'active' | 'disabled';

export type AccountListParams = { page: number; size: number; query: string; status: AccountStatusFilter };

export async function listAccounts({ page, size, query, status }: AccountListParams): Promise<PageResponse<PlatformAccount>> {
  const payload = await api.get<unknown>(`/platform/accounts?${pageQuery(page, size, { q: query.trim(), status })}`);
  return readPage<PlatformAccount>(payload);
}

export function getAccountDetail(id: number): Promise<PlatformAccountDetail> {
  return api.get<PlatformAccountDetail>(`/platform/accounts/${id}`);
}

export async function changeAccountStatus(id: number, request: AccountStatusRequest): Promise<void> {
  await api.patch<unknown>(`/platform/accounts/${id}/status`, request);
}
