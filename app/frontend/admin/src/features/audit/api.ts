import { pageQuery, readPage } from '../../shared/domain/pagination';
import type { AuditRow, PageResponse } from '../../shared/models/api';
import { api } from '../../shared/services/api';

export const AUDIT_PAGE_SIZE = 100;

export type AuditListParams = { page: number; size: number; action: string };

export async function listAudit({ page, size, action }: AuditListParams): Promise<PageResponse<AuditRow>> {
  const payload = await api.get<unknown>(`/platform/audit?${pageQuery(page, size, { action })}`);
  return readPage<AuditRow>(payload);
}
