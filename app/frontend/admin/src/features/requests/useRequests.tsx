import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { pageQuery, readPage } from '../../shared/domain/pagination';
import { RequestGate } from '../../shared/domain/requestGeneration';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { JoinRequestRow } from '../../shared/models/api';

/** 申请列表分页大小；后端默认 50、上限 200。 */
const PAGE_SIZE = 50;

export function useRequests({ token, onCount }: { token: string; onCount: (count: number) => void }) {
  const [rows, setRows] = useState<JoinRequestRow[]>([]);
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const { confirm, confirmNode } = useConfirmDialog();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // 切换状态筛选或翻页时，旧请求的响应晚到也不能覆盖当前列表。
  const gate = useRef(new RequestGate());
  const mounted = useRef(true);
  const requestScope = useRef({ status, page });
  requestScope.current = { status, page };

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; gate.current.invalidate(); };
  }, []);

  async function reload() {
    const ticket = gate.current.begin();
    const { status: currentStatus, page: currentPage } = requestScope.current;
    setLoading(true);
    try {
      const payload = await api.get<unknown>(`/tenant/join-requests?${pageQuery(currentPage, PAGE_SIZE, { status: currentStatus })}`);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      const result = readPage<JoinRequestRow>(payload);
      setRows(result.items); setTotal(result.total); setError('');
      // 顶栏徽标是“待审核”总数，与当前页无关。
      if (currentStatus === 'pending') onCount(result.total);
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket)) setLoading(false);
    }
  }
  useEffect(() => { void reload(); }, [status, page]);

  useEffect(() => {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > pages) setPage(pages);
  }, [page, total]);

  function changeStatus(next: string) {
    setPage(1);
    setStatus(next);
  }

  async function review(row: JoinRequestRow, approve: boolean) {
    // 此前用 window.prompt 允许"可选"原因，导致身份绑定审核可以无理由拒绝。
    // 现在通过/拒绝都要求填写说明，并写入记录。
    const answer = await confirm({
      title: approve ? '通过这条身份申请？' : '拒绝这条身份申请？',
      body: approve
        ? <p>通过后申请人将获得对应组织身份。请说明核实依据，便于事后追溯。</p>
        : <p>拒绝理由会展示给申请人。请说明拒绝依据。</p>,
      requireReason: true,
      reasonLabel: approve ? '核实情况（必填）' : '拒绝理由（必填，会展示给申请人）',
      confirmText: approve ? '确认通过' : '确认拒绝',
      danger: !approve,
    });
    if (!answer?.reason) return;
    const note = answer.reason;
    if (note === null) return;
    setBusy(true); setError('');
    try {
      await api.post(`/tenant/join-requests/${row.id}/${approve ? 'approve' : 'reject'}`, { note: note.trim() || null });
      // 当前页最后一条被处理后回退一页，避免停留在空页。
      if (rows.length === 1 && page > 1) setPage(page - 1);
      else await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return {
    rows, status, changeStatus, page, setPage, pageSize: PAGE_SIZE, total,
    loading, error, setError, busy, review, confirmNode,
  };
}
