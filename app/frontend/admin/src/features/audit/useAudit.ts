import { useState } from 'react';
import { usePagedQuery } from '../../shared/hooks/usePagedQuery';
import type { AuditRow } from '../../shared/models/api';
import { AUDIT_PAGE_SIZE, listAudit } from './api';

export function useAudit() {
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [targetId, setTargetId] = useState('');
  const { items: rows, total, page, setPage, pageSize, loading, error, setError, reload } = usePagedQuery<AuditRow>(
    (nextPage, size) => listAudit({ page: nextPage, size, action, target_type: targetType, target_id: targetId }),
    { pageSize: AUDIT_PAGE_SIZE, queryKey: action },
  );
  return { rows, page, setPage, pageSize, total, action, setAction, targetType, setTargetType, targetId, setTargetId, loading, error, setError, reload };
}
