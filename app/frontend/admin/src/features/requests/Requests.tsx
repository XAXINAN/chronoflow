import { formatTime } from '../../shared/domain/presentation';
import { Empty, ErrorBar, Pagination } from '../../shared/components/shell';

// ---------------- 绑定审核 ----------------

import { useRequests } from './useRequests';
export function Requests({ token, onCount }: { token: string; onCount: (count: number) => void }) {
  const { rows, status, changeStatus, page, setPage, pageSize, total, loading, error, setError, busy, review, confirmNode } = useRequests({ token, onCount });

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <div className="notice">审核前请自行核实申请人身份。租户 ID 与学号只用于定位名单记录，不能作为身份验证依据。仅显示你有权审核的申请。</div>
    <section className="panel">
      <div className="panel-head">
        <div><h2>绑定申请</h2></div>
        <select className="inline-select" value={status} onChange={e => changeStatus(e.target.value)}>
          <option value="pending">待审核</option>
          <option value="approved">已通过</option>
          <option value="rejected">已拒绝</option>
          <option value="withdrawn">已撤回</option>
          <option value="all">全部</option>
        </select>
      </div>
      {loading ? <div className="loading">加载中…</div> : <div className="table-wrap"><table>
        <thead><tr><th>申请人</th><th>名单记录</th><th>所属组织</th><th>申请时间</th><th>状态</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td><b>{row.applicant.nickname}</b><small className="table-sub">{row.applicant.phone_masked} · 账号 {row.applicant.user_id}</small></td>
            <td><b>{row.person.name}</b><small className="table-sub">{row.person.personnel_number}</small></td>
            <td>{row.organizations.length ? row.organizations.map(o => <span key={o.id} className="tag">{o.name}</span>) : <span className="subtle">未分配</span>}</td>
            <td>{formatTime(row.created_at)}</td>
            <td><span className={`status ${row.status === 'pending' ? 'pending' : ''}`}><i />{{ pending: '待审核', approved: '已通过', rejected: '已拒绝', withdrawn: '已撤回' }[row.status]}</span></td>
            <td className="align-right">
              {row.status === 'pending' ? <>
                <button className="text-action" disabled={busy} onClick={() => void review(row, true)}>通过</button>
                <button className="text-action danger-action" disabled={busy} onClick={() => void review(row, false)}>拒绝</button>
              </> : <span className="subtle">{row.reviewer || '—'}{row.decision_note ? ` · ${row.decision_note}` : ''}</span>}
            </td>
          </tr>)}
        </tbody>
      </table>{rows.length === 0 && <Empty text="暂无申请" />}</div>}
      <Pagination page={page} total={total} pageSize={pageSize} onChange={setPage} unit="条申请" />
    </section>
      {confirmNode}
    </>;
}
