import { EmptyOrError, ErrorBar, Pagination } from '../../shared/components/shell';
import { ACTION_LABELS, actionLabel, actorLabel, formatTime, resultLabel } from '../../shared/domain/presentation';
import { useAudit } from './useAudit';

// ---------------- 审计 ----------------

export function Audit() {
  const { rows, page, setPage, pageSize, total, action, setAction, targetType, setTargetType, targetId, setTargetId, loading, error, setError, reload } = useAudit();

  return <>
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />
    <section className="panel">
      <div className="panel-head">
        <div><h2>审计记录</h2></div>
        <div className="filters">
          <select className="inline-select" value={action} onChange={e => { setPage(1); setAction(e.target.value); }}>
            <option value="">全部动作</option>
            {Object.entries(ACTION_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <div className="search-box"><input value={targetType} onChange={e => setTargetType(e.target.value)} aria-label="对象类型" placeholder="对象类型" /></div>
          <div className="search-box"><input value={targetId} onChange={e => setTargetId(e.target.value)} aria-label="对象 ID" placeholder="对象 ID" /></div>
          <button className="button ghost" onClick={() => page === 1 ? void reload() : setPage(1)}>筛选</button>
        </div>
      </div>
      {loading ? <div className="loading">加载中…</div> : <EmptyOrError error={error} empty={rows.length === 0} emptyText="暂无审计记录">
        <div className="table-wrap"><table>
          <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>结果</th><th>原因</th></tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.id}>
              <td>{formatTime(row.created_at)}</td>
              <td>{actorLabel(row.actor_kind)}{row.actor_admin_id ? ` #${row.actor_admin_id}` : ''}</td>
              <td>{actionLabel(row.action)}</td>
              <td>{row.target_type}{row.target_id ? ` #${row.target_id}` : ''}</td>
              <td>{resultLabel(row.result)}</td>
              <td>{row.reason || <span className="subtle">—</span>}</td>
            </tr>)}
          </tbody>
        </table></div>
      </EmptyOrError>}
      <Pagination page={page} total={total} pageSize={pageSize} onChange={setPage} unit="条" disabled={loading} hideWhenSinglePage />
    </section>
  </>;
}
