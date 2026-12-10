import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { RequestGate } from '../../shared/domain/requestGeneration';
import type { AuditRow } from '../../shared/models/api';

export function useAudit({ token }: { token: string }) {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // 筛选/页码快速变化时，只有最新一次请求可以写入表格；成功时清除上一次错误。
  const gate = useRef(new RequestGate());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; gate.current.invalidate(); };
  }, []);

  async function reload() {
    const ticket = gate.current.begin();
    setLoading(true);
    try {
      const result = await api.get<{ total: number; items: AuditRow[] }>(`/platform/audit?page=${page}&size=100${action ? `&action=${encodeURIComponent(action)}` : ''}`, token);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setRows(result.items); setTotal(result.total); setError('');
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket)) setLoading(false);
    }
  }

  useEffect(() => { void reload(); }, [action, page]);

  return { rows, page, setPage, total, action, setAction, loading, error, setError, reload };
}
