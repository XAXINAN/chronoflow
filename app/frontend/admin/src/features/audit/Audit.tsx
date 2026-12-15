import { useState } from 'react';
import { DepartmentAudit } from '../departments/DepartmentAudit';
import { ACTOR_LABELS, ACTION_LABELS, formatTime } from '../../shared/domain/presentation';
import { Empty, ErrorBar } from '../../shared/components/shell';

// ---------------- 审计 ----------------

import { useAudit } from './useAudit';
export function Audit({ token }: { token: string }) {
  const [organizationCode,setOrganizationCode] = useState('');
  const [selectedOrganization,setSelectedOrganization] = useState('');
  const { rows, page, setPage, total, action, setAction, loading, error, setError, reload } = useAudit({ token });

  return <>
    <section className="panel"><div className="panel-head"><h2>组织部门审计</h2></div><form className="form-row" onSubmit={e=>{e.preventDefault();setSelectedOrganization(organizationCode.trim().toUpperCase());}}><input required value={organizationCode} onChange={e=>setOrganizationCode(e.target.value)} placeholder="组织 ID（含已注销组织）"/><button className="button ghost">查询</button></form></section>
    {selectedOrganization && <DepartmentAudit key={selectedOrganization} token={token} path={`/platform/organization-recovery/${encodeURIComponent(selectedOrganization)}/audit`} />}
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />
    <section className="panel">
      <div className="panel-head">
        <div><h2>审计记录</h2></div>
        <select className="inline-select" value={action} onChange={e => { setPage(1); setAction(e.target.value); }}>
          <option value="">全部动作</option>
          {Object.entries(ACTION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      {loading ? <div className="loading">加载中…</div> : <div className="table-wrap"><table>
        <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>结果</th><th>原因</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td>{formatTime(row.created_at)}</td>
            <td>{ACTOR_LABELS[row.actor_kind] ?? row.actor_kind}{row.actor_admin_id ? ` #${row.actor_admin_id}` : ''}</td>
            <td>{ACTION_LABELS[row.action] ?? row.action}</td>
            <td>{row.target_type}{row.target_id ? ` #${row.target_id}` : ''}</td>
            <td>{['success', 'ok'].includes(row.result) ? '成功' : row.result}</td>
            <td>{row.reason || <span className="subtle">—</span>}</td>
          </tr>)}
        </tbody>
      </table>{rows.length === 0 && <Empty text="暂无审计记录" />}</div>}
    {total > 100 && <div className="pagination"><span>共 {total} 条 · 第 {page} 页</span><button className="button ghost" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>上一页</button><button className="button ghost" disabled={page * 100 >= total || loading} onClick={() => setPage(page + 1)}>下一页</button></div>}
    </section>
  </>;
}
