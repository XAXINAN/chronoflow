import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../shared/domain/errors';
import { RequestGate } from '../../shared/domain/requestGeneration';
import { validateActionReason } from '../../shared/domain/validation';
import { usePagedQuery } from '../../shared/hooks/usePagedQuery';
import type { PlatformAccount, PlatformAccountDetail } from '../../shared/models/api';
import { ACCOUNT_PAGE_SIZE, changeAccountStatus, getAccountDetail, listAccounts, type AccountStatusFilter } from './api';

/** Coordinates account queries and mutations; the workspace renders the returned state. */
export function usePlatformAccounts() {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AccountStatusFilter>('all');
  const { items, total, page, setPage, pageSize, loading, error, setError, reload } = usePagedQuery<PlatformAccount>(
    (nextPage, size) => listAccounts({ page: nextPage, size, query, status: statusFilter }),
    { pageSize: ACCOUNT_PAGE_SIZE, queryKey: statusFilter },
  );
  const [detail, setDetail] = useState<PlatformAccountDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const detailGate = useRef(new RequestGate());
  const detailRef = useRef<PlatformAccountDetail | null>(null);
  detailRef.current = detail;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      detailGate.current.invalidate();
    };
  }, []);

  async function open(account: PlatformAccount) {
    const ticket = detailGate.current.begin();
    setError('');
    try {
      const next = await getAccountDetail(account.id);
      if (mounted.current && detailGate.current.isCurrent(ticket)) setDetail(next);
    } catch (err) {
      if (mounted.current && detailGate.current.isCurrent(ticket)) setError(errorMessage(err, '加载失败'));
    }
  }

  function closeDetail() {
    detailGate.current.invalidate();
    setDetail(null);
  }

  async function setStatus(account: PlatformAccount, disabled: boolean, reason: string) {
    const validation = validateActionReason(reason);
    if (validation) { setError(validation); return; }
    setBusy(true);
    setError('');
    const detailTicket = detailGate.current.begin();
    try {
      await changeAccountStatus(account.id, { disabled, reason: reason.trim() });
      if (!mounted.current) return;
      await reload();
      if (!mounted.current || detailRef.current?.id !== account.id || !detailGate.current.isCurrent(detailTicket)) return;
      const next = await getAccountDetail(account.id);
      if (mounted.current && detailGate.current.isCurrent(detailTicket)) setDetail(next);
    } catch (err) {
      if (mounted.current) setError(errorMessage(err, '操作失败'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return { items, page, setPage, pageSize, total, query, setQuery, statusFilter, setStatusFilter, loading, error, setError, detail, closeDetail, busy, reload, open, setStatus };
}
