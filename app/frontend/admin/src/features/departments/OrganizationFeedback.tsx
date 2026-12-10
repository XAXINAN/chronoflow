import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { RequestGate, appendUnique } from '../../shared/domain/requestGeneration';
import { Empty, ErrorBar } from '../../shared/components/shell';
import { useConfirmDialog } from '../../shared/components/confirm';

type Feedback = { id: number; departmentName: string; personnelNumber: string; message: string; status: string; resolution: string | null; createdAt: string };

export function OrganizationFeedback({ token, tenant }: { token: string; tenant: number }) {
  const [items, setItems] = useState<Feedback[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirm, confirmNode } = useConfirmDialog();
  // 同一实例内切换组织不会重新挂载，刷新/加载更多仍可能乱序，代次守卫避免旧响应覆盖。
  const gate = useRef(new RequestGate());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; gate.current.invalidate(); };
  }, []);

  const reload = useCallback(async () => {
    const ticket = gate.current.begin();
    setLoading(true);
    try {
      const page = await api.get<Feedback[]>(`/department-admin/organizations/${tenant}/feedback`, token);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setItems(page);
      setHasMore(page.length === 100);
      setError('');
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket)) setLoading(false);
    }
  }, [tenant, token]);

  async function loadMore() {
    if (!items.length || busy) return;
    const ticket = gate.current.begin();
    setBusy(true);
    try {
      const page = await api.get<Feedback[]>(`/department-admin/organizations/${tenant}/feedback?before=${items[items.length - 1].id}`, token);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setItems(previous => appendUnique(previous, page, item => item.id));
      setHasMore(page.length === 100);
      setError('');
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket)) setBusy(false);
    }
  }

  useEffect(() => {
    setItems([]); setHasMore(false);
    void reload();
  }, [reload]);

  async function resolve(item: Feedback) {
    const answer = await confirm({
      title: item.status === 'resolved' ? '修改处理说明' : '处理这条反馈',
      body: <>
        <p>{item.departmentName} · {item.personnelNumber}</p>
        <p className="subtle">{item.message}</p>
      </>,
      requireReason: true,
      reasonLabel: '处理说明（必填，成员可见）',
      reasonPlaceholder: '请说明处理方式或结论',
      confirmText: item.status === 'resolved' ? '保存说明' : '标记已处理',
    });
    if (!answer?.reason) return;

    setBusy(true); setError('');
    try {
      await api.post(`/department-admin/organizations/${tenant}/feedback/${item.id}/resolve`, { resolution: answer.reason }, token);
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : '处理失败'); }
    finally { setBusy(false); }
  }

  return <>
    {confirmNode}
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />
    <section className="panel">
      <div className="panel-head"><h2>组织反馈</h2></div>
      {loading && !items.length ? <p>加载中…</p> : <>
        {items.map(item => <div key={item.id} className="feedback-item">
          <b>{item.departmentName} · {item.personnelNumber}</b>
          <p>{item.message}</p>
          <small>{new Date(item.createdAt).toLocaleString('zh-CN')} · {item.status === 'resolved' ? '已处理' : '待处理'}</small>
          {item.resolution && <p>处理说明：{item.resolution}</p>}
          <p><button type="button" className="text-action" disabled={busy} onClick={() => void resolve(item)}>
            {item.status === 'resolved' ? '修改处理说明' : '处理反馈'}
          </button></p>
        </div>)}
        {!items.length && <Empty text="暂无可处理的反馈。" />}
        {hasMore && <button type="button" className="button ghost" disabled={busy} onClick={() => void loadMore()}>加载更多</button>}
      </>}
    </section>
  </>;
}
