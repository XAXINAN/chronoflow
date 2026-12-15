import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { RequestGate, appendUnique } from '../../shared/domain/requestGeneration';
import { Empty, ErrorBar } from '../../shared/components/shell';
type Audit={id:number;actorUserId:number|null;actorAdminId:number|null;departmentName:string;action:string;targetId:number|null;result:string;detail:string|null;createdAt:string};

export function DepartmentAudit({ token, path }: { token: string; path: string }) {
  const [rows, setRows] = useState<Audit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  // 审计上下文按 path（组织）隔离：切换组织、重复刷新或卸载后，
  // 旧请求和旧的「加载更多」都不能写入新组织的列表。
  const gate = useRef(new RequestGate());
  const mounted = useRef(true);
  const pathRef = useRef(path);
  pathRef.current = path;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; gate.current.invalidate(); };
  }, []);

  const load = useCallback(async () => {
    const ticket = gate.current.begin();
    setLoading(true);
    try {
      const page = await api.get<Audit[]>(path, token);
      if (!mounted.current || !gate.current.isCurrent(ticket) || pathRef.current !== path) return;
      setRows(page); setHasMore(page.length === 100); setError('');
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket) || pathRef.current !== path) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket) && pathRef.current === path) setLoading(false);
    }
  }, [path, token]);

  useEffect(() => { setRows([]); setHasMore(false); void load(); }, [load]);

  async function loadMore() {
    if (!rows.length || loading) return;
    const ticket = gate.current.begin();
    setLoading(true);
    try {
      const separator = path.includes('?') ? '&' : '?';
      const page = await api.get<Audit[]>(`${path}${separator}before=${rows[rows.length - 1].id}`, token);
      if (!mounted.current || !gate.current.isCurrent(ticket) || pathRef.current !== path) return;
      setRows(previous => appendUnique(previous, page, row => row.id));
      setHasMore(page.length === 100);
      setError('');
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket) || pathRef.current !== path) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket) && pathRef.current === path) setLoading(false);
    }
  }

  return <section className="panel">
    <div className="panel-head"><h2>部门操作审计</h2><button className="button ghost" disabled={loading} onClick={() => void load()}>刷新</button></div>
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void load()} />
    {loading && !rows.length ? <p>加载中…</p> : <div className="table-wrap">
      <table><thead><tr><th>时间</th><th>部门</th><th>操作人</th><th>操作</th><th>目标</th><th>结果 / 详情</th></tr></thead>
        <tbody>{rows.map(a => <tr key={a.id}><td>{new Date(a.createdAt).toLocaleString('zh-CN')}</td><td>{a.departmentName}</td><td>{a.actorUserId ? `个人账号 ${a.actorUserId}` : a.actorAdminId ? `平台管理员 ${a.actorAdminId}` : '已注销账号'}</td><td>{a.action}</td><td>{a.targetId ?? '—'}</td><td>{a.result}{a.detail && <small className="table-sub">{a.detail}</small>}</td></tr>)}</tbody>
      </table>
      {!rows.length && <Empty text="暂无审计记录。" />}
      {hasMore && <button className="button ghost" disabled={loading} onClick={() => void loadMore()}>加载更多</button>}
    </div>}
  </section>;
}
