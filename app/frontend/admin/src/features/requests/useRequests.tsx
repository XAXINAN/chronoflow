import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { JoinRequestRow } from '../../shared/models/api';

export function useRequests({ token, onCount }: { token: string; onCount: (count: number) => void }) {
  const [rows, setRows] = useState<JoinRequestRow[]>([]);
  const [status, setStatus] = useState('pending');
  const { confirm, confirmNode } = useConfirmDialog();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function reload() {
    setLoading(true);
    try {
      const result = await api.get<{ items: JoinRequestRow[] }>(`/tenant/join-requests?status=${status}`);
      setRows(result.items);
      if (status === 'pending') onCount(result.items.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void reload(); }, [status]);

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
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return { rows, status, setStatus, loading, error, setError, busy, review, confirmNode };
}
