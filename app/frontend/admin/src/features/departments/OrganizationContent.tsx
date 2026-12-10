import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { RequestGate, appendUnique } from '../../shared/domain/requestGeneration';
import { Empty, ErrorBar } from '../../shared/components/shell';
import { useConfirmDialog } from '../../shared/components/confirm';

type Department = { tenantId:number; id:number; name:string; publicDepartmentId:number };
type Content = { id:number; tenantId:number; kind:'event'|'todo'; title:string; notes:string|null; scheduledAt:string|null };
type Entry = { content:Content; departmentIds:number[] };

export function OrganizationContent({ token, tenant, departments }: {token:string; tenant:number; departments:Department[]}) {
  const [rows,setRows]=useState<Entry[]>([]);
  const [hasMore,setHasMore]=useState(false);
  const [loading,setLoading]=useState(true);
  const [kind,setKind]=useState<'event'|'todo'>('event');
  const [title,setTitle]=useState('');
  const [notes,setNotes]=useState('');
  const [time,setTime]=useState('');
  const [audience,setAudience]=useState<number[]>([]);
  const [editing,setEditing]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const { confirm, confirmNode } = useConfirmDialog();
  // 刷新与加载更多共用代次：保存/删除后的刷新、分页和切换组织都不能互相覆盖。
  const gate = useRef(new RequestGate());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; gate.current.invalidate(); };
  }, []);

  const available=departments.filter(d => d.tenantId===tenant);

  const reload=useCallback(async () => {
    const ticket = gate.current.begin();
    setLoading(true);
    try {
      const page=await api.get<Entry[]>(`/department-admin/organizations/${tenant}/content`,token);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setRows(page);
      setHasMore(page.length===100);
      setError('');
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket)) setLoading(false);
    }
  },[tenant,token]);

  async function loadMore(){
    if(!rows.length || busy)return;
    const ticket = gate.current.begin();
    setBusy(true);
    try{
      const page=await api.get<Entry[]>(`/department-admin/organizations/${tenant}/content?before=${rows[rows.length-1].content.id}`,token);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setRows(previous=>appendUnique(previous,page,entry=>entry.content.id));
      setHasMore(page.length===100);
      setError('');
    }catch(err){
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error?err.message:'加载失败');
    }finally{
      if (mounted.current && gate.current.isCurrent(ticket)) setBusy(false);
    }
  }

  useEffect(() => {
    setEditing(null); setAudience([]); setTitle(''); setNotes(''); setTime(''); setKind('event'); setRows([]); setHasMore(false);
    void reload();
  },[reload]);

  function reset() { setEditing(null); setTitle(''); setNotes(''); setTime(''); setAudience([]); setKind('event'); }
  function edit(row:Entry) {
    const c=row.content; setEditing(c.id); setKind(c.kind); setTitle(c.title); setNotes(c.notes ?? ''); setAudience(row.departmentIds);
    if (c.scheduledAt) { const date=new Date(c.scheduledAt); const local=new Date(date.getTime()-date.getTimezoneOffset()*60000); setTime(local.toISOString().slice(0,16)); } else setTime('');
  }
  async function submit(e:React.FormEvent) {
    e.preventDefault(); setError(''); setNotice('');
    if (!audience.length || (kind==='event' && !time)) { setError('请选择可见部门并填写日程时间'); return; }
    setBusy(true);
    try {
      const body={kind,title:title.trim(),notes:notes.trim() || null,scheduled_at:time ? new Date(time).toISOString() : null,department_ids:audience};
      const path=`/department-admin/organizations/${tenant}/content`;
      if (editing) await api.put(`${path}/${editing}`,body,token); else await api.post(path,body,token);
      reset(); await reload(); setNotice('内容已保存');
    } catch (err) { setError(err instanceof Error ? err.message : '保存失败'); }
    finally { setBusy(false); }
  }
  async function remove(row:Entry) {
    const ok = await confirm({
      title: `删除「${row.content.title}」？`,
      body: <p>删除后该内容将不再对部门成员可见，此操作不可恢复。</p>,
      confirmText: '确认删除',
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setError('');
    try { await api.del(`/department-admin/organizations/${tenant}/content/${row.content.id}`,token); await reload(); if (editing===row.content.id) reset(); }
    catch (err) { setError(err instanceof Error ? err.message : '删除失败'); }
    finally { setBusy(false); }
  }
  return <>
    {confirmNode}
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />
    {notice && <p role="status">{notice}</p>}
    <section className="panel"><div className="panel-head"><h2>{editing ? '编辑组织内容' : '发布组织内容'}</h2></div>
      <form onSubmit={e => void submit(e)}>
        <label>类型<select disabled={editing!==null} value={kind} onChange={e => setKind(e.target.value as 'event'|'todo')}><option value="event">日程</option><option value="todo">待办</option></select></label>
        <label>标题<input required maxLength={300} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label>{kind==='event' ? '日程时间' : '时间（可选）'}<input type="datetime-local" required={kind==='event'} value={time} onChange={e => setTime(e.target.value)} /></label>
        <label>说明<textarea maxLength={10000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
        <fieldset><legend>可见部门</legend><p className="modal-hint">仅所选部门的已申领成员可见。</p>
          {available.map(d => <label key={d.id} style={{display:'block'}}><input type="checkbox" checked={audience.includes(d.id)} onChange={e => setAudience(previous => e.target.checked ? [...previous,d.id] : previous.filter(id => id!==d.id))} /> {d.name}（{d.publicDepartmentId}）</label>)}
        </fieldset>
        <div className="form-row"><button className="button primary" disabled={busy}>{busy ? '保存中…' : '保存'}</button>{editing!==null && <button type="button" className="button ghost" onClick={reset}>取消编辑</button>}</div>
      </form>
    </section>
    <section className="panel"><div className="panel-head"><h2>已发布内容</h2></div>
      {loading && !rows.length ? <p>加载中…</p> : <div className="table-wrap"><table><thead><tr><th>类型</th><th>标题</th><th>时间</th><th>可见部门</th><th>操作</th></tr></thead><tbody>
        {rows.map(row => <tr key={row.content.id}><td>{row.content.kind==='event' ? '日程' : '待办'}</td><td>{row.content.title}</td><td>{row.content.scheduledAt ? new Date(row.content.scheduledAt).toLocaleString('zh-CN') : '—'}</td><td>{row.departmentIds.map(id => available.find(d => d.id===id)?.name ?? id).join('、')}</td><td><button className="text-action" onClick={() => edit(row)}>编辑</button><button className="text-action danger-action" disabled={busy} onClick={() => void remove(row)}>删除</button></td></tr>)}
      </tbody></table>{!rows.length && <Empty text="暂无可管理的内容。" />}{hasMore && <button className="button ghost" disabled={busy} onClick={() => void loadMore()}>加载更多</button>}</div>}
    </section>
  </>;
}
