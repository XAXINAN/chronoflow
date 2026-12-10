import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import type { AuditRow } from '../../shared/models/api';

export function useAudit({ token }: { token: string }) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const result = await api.get<{ total: number; items: AuditRow[] }>(`/platform/audit?page=${page}&size=100${action ? `&action=${encodeURIComponent(action)}` : ''}`);
        setRows(result.items); setTotal(result.total);
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载失败');
      } finally {
        setLoading(false);
      }
    })();
  }, [action, page]);

  return { rows, page, setPage, total, action, setAction, loading, error, setError };
}
