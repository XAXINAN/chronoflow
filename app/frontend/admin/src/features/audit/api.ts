import { pageQuery, readPage } from '../../shared/domain/pagination';
import type { AuditRow, PageResponse } from '../../shared/models/api';
import { api } from '../../shared/services/api';

export const AUDIT_PAGE_SIZE = 100;

export type AuditListParams = { page: number; size: number; action: string; target_type: string; target_id: string };

export async function listAudit({ page, size, action, target_type, target_id }: AuditListParams): Promise<PageResponse<AuditRow>> {
  const payload = await api.get<unknown>(`/platform/audit?${pageQuery(page, size, { action, target_type, target_id })}`);
  return readPage<AuditRow>(payload);
}
