import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { PlatformAccount, PlatformAccountDetail } from '../../shared/models/api';

/** Coordinates account queries and mutations; the workspace renders the returned state. */
export function usePlatformAccounts(token: string) {
  const [items, setItems] = useState<PlatformAccount[]>([]);
  const [page, setPage] = useState(1);
  const { confirm, confirmNode } = useConfirmDialog();
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<PlatformAccountDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const listGeneration = useRef(0);
  const detailGeneration = useRef(0);
  const active = useRef(false);
  const currentQuery = useRef({ page, query, token });
  currentQuery.current = { page, query, token };

  async function reload() {
    if (!active.current) return;
    const current = currentQuery.current;
    const generation = ++listGeneration.current;
    setLoading(true);
    try {
      const result = await api.get<{ total: number; items: PlatformAccount[] }>(`/platform/accounts?page=${current.page}&size=50${current.query.trim() ? `&q=${encodeURIComponent(current.query.trim())}` : ''}`, current.token);
      if (generation === listGeneration.current) { setItems(result.items); setTotal(result.total); }
    } catch (err) {
      if (generation === listGeneration.current) setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (generation === listGeneration.current) setLoading(false);
    }
  }
  useEffect(() => {
    active.current = true;
    void reload();
    return () => { active.current = false; listGeneration.current++; detailGeneration.current++; };
  }, [page, token]);

  async function open(account: PlatformAccount) {
    const generation = ++detailGeneration.current;
    setError('');
    try {
      const next = await api.get<PlatformAccountDetail>(`/platform/accounts/${account.id}`, token);
      if (generation === detailGeneration.current) setDetail(next);
    } catch (err) {
      if (generation === detailGeneration.current) setError(err instanceof Error ? err.message : '加载失败');
    }
  }

  function closeDetail() { detailGeneration.current++; setDetail(null); }

  async function toggle(account: PlatformAccount) {
    const disabled = !account.disabled;
    const answer = await confirm({
      title: disabled ? '限制该账号登录？' : '恢复该账号登录？',
      body: disabled
        ? <p>限制后该账号将无法登录。此操作会写入审计。</p>
        : <p>恢复后该账号可重新登录。此操作会写入审计。</p>,
      requireReason: true,
      reasonLabel: `${disabled ? '限制' : '恢复'}原因（必填，将写入审计）`,
      confirmText: disabled ? '确认限制' : '确认恢复',
      danger: disabled,
    });
    if (!answer?.reason) return;
    const reason = answer.reason;
    if (!reason || reason.trim().length < 2) { setError('请填写原因（至少 2 个字符）'); return; }
    setBusy(true); setError('');
    const generation = detailGeneration.current;
    try {
      await api.patch(`/platform/accounts/${account.id}/status`, { disabled, reason: reason.trim() }, token);
      if (!active.current) return;
      await reload();
      if (active.current && detail?.id === account.id && generation === detailGeneration.current) {
        const next = await api.get<PlatformAccountDetail>(`/platform/accounts/${account.id}`, token);
        if (generation === detailGeneration.current) setDetail(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return { items, page, setPage, total, query, setQuery, loading, error, setError, detail, closeDetail, busy, reload, open, toggle, confirmNode };
}
