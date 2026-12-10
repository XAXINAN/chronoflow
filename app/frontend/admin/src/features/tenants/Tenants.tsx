import { useTenantAdminDialog } from '../administrators/useTenantAdminDialog';
import { formatTime } from '../../shared/domain/presentation';
import { usePlatformTenants } from './usePlatformTenants';
import type { PlatformTenant, PlatformTenantDetail } from '../../shared/models/api';
import { Empty, ErrorBar, Metric, StatusPill } from '../../shared/components/shell';

// ---------------- 租户 ----------------

export function Tenants({ token }: { token: string }) {
  const { items, query, setQuery, loading, error, setError, creating, setCreating, detail, setDetail, busy, reload, create, open, setStatus, shown, refreshDetail, confirmNode } = usePlatformTenants();

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <div className="metrics">
      <Metric label="租户总数" value={items.length} trend="不含历史默认组织" />
      <Metric label="正常服务" value={items.filter(i => !i.disabled).length} />
      <Metric label="已停用" value={items.filter(i => i.disabled).length} />
    </div>
    <section className="panel">
      <div className="panel-head">
        <div><h2>开通租户</h2></div>
      </div>
      <div className="form-row">
        <input value={creating} onChange={e => setCreating(e.target.value)} placeholder="租户名称，例如 杭州第一中学" maxLength={80} />
        <button className="button primary" disabled={busy} onClick={() => void create()}>开通租户</button>
      </div>
    </section>
    <section className="panel">
      <div className="panel-head">
        <div><h2>租户列表</h2></div>
        <div className="search-box"><input value={query} onChange={e => setQuery(e.target.value)} aria-label="筛选租户名称或租户 ID" placeholder="名称或租户 ID" /></div>
      </div>
      {loading ? <div className="loading">加载中…</div> : <div className="table-wrap"><table>
        <thead><tr><th>租户</th><th>租户 ID</th><th>租户管理员</th><th>组织 / 人员</th><th>状态</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {shown.map(tenant => <tr key={tenant.id}>
            <td><button className="row-link" onClick={() => void open(tenant)}>{tenant.name}</button><small className="table-sub">开通于 {formatTime(tenant.created_at)}</small></td>
            <td><code>{tenant.code || '—'}</code></td>
            <td>{tenant.primary_admin_username || <span className="subtle">未指定</span>}</td>
            <td>{tenant.organization_count} 个组织 · {tenant.person_count} 人</td>
            <td><StatusPill disabled={tenant.disabled} /></td>
            <td className="align-right">
              <button className={`text-action ${tenant.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={e => { e.stopPropagation(); void setStatus(tenant, !tenant.disabled); }}>
                {tenant.disabled ? '恢复服务' : '停用租户'}
              </button>
            </td>
          </tr>)}
        </tbody>
      </table>{shown.length === 0 && <Empty text={query.trim() ? "没有匹配的租户" : "还没有租户，先在上方开通一个。"} />}</div>}
    </section>
    {detail && <TenantAdminDialog token={token} tenant={detail} onClose={() => setDetail(null)} onChanged={refreshDetail} />}
    {confirmNode}
  </>;
}

function TenantAdminDialog({ token, tenant, onClose, onChanged }: { token: string; tenant: PlatformTenantDetail; onClose: () => void; onChanged: () => Promise<void> }) {
  const { username, setUsername, password, setPassword, busy, error, setError, submit, existing } = useTenantAdminDialog({ tenant, onClose, onChanged });

  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="edit-modal">
      <div className="modal-head"><div><p className="eyebrow">{tenant.code}</p><h2>{tenant.name}</h2></div><button className="icon-button" onClick={onClose}>×</button></div>
      <ErrorBar message={error} onClose={() => setError('')} />
      <div className="detail-grid">
        <div><span>服务状态</span><StatusPill disabled={tenant.disabled} /></div>
        <div><span>组织 / 人员</span>{tenant.organization_count} / {tenant.person_count}</div>
        <div><span>已绑定账号</span>{tenant.bound_persons}</div>
        <div><span>待审核申请</span>{tenant.pending_requests}</div>
      </div>
      {existing ? <p className="modal-hint">首位租户管理员：{existing.username}{existing.disabled ? '（已停用）' : ''}</p> : <>
        <p className="modal-hint">该租户还没有租户管理员。创建后请通过安全渠道告知对方初始密码，首次使用后应尽快修改。</p>
        <label>管理员账号<input value={username} onChange={e => setUsername(e.target.value)} placeholder="至少 3 个字符" autoComplete="off" /></label>
        <label>初始密码<input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="至少 12 位" autoComplete="new-password" /></label>
        <div className="modal-actions"><button className="button ghost" onClick={onClose}>取消</button><button className="button primary" disabled={busy} onClick={() => void submit()}>创建租户管理员</button></div>
    </>}
    </div>
  </div>;
}
