import { TenantAdministrators } from '../departments/TenantAdministrators';
import { CreateOrganization } from '../departments/CreateOrganization';
import { formatTime } from '../../shared/domain/presentation';
import { api } from '../../shared/services/api';
import { useConfirmDialog } from '../../shared/components/confirm';
import { useState } from 'react';
import { usePlatformTenants } from './usePlatformTenants';
import type { PlatformTenant, PlatformTenantDetail } from '../../shared/models/api';
import { Empty, ErrorBar, Metric, Pagination, StatusPill } from '../../shared/components/shell';

// ---------------- 租户 ----------------

export function Tenants({ token }: { token: string }) {
  const { items, page, pageSize, total, setPage, query, setQuery, submittedQuery, submitSearch, loading, error, setError, detail, busy, opening, reload, open, setStatus, refreshDetail, closeDetail, confirmNode } = usePlatformTenants();

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <div className="metrics">
      <Metric label="租户总数" value={total} trend={submittedQuery ? '当前搜索条件' : '全部租户'} />
      <Metric label="本页正常" value={items.filter(i => !i.disabled).length} trend={`本页 ${items.length} 个`} />
      <Metric label="本页停用" value={items.filter(i => i.disabled).length} trend="当前页统计" />
    </div>
    <CreateOrganization token={token} onCreated={() => void reload()} />
    <section className="panel">
      <div className="panel-head">
        <div><h2>租户列表</h2>{submittedQuery && <p className="subtle">当前筛选：{submittedQuery}</p>}</div>
        <div className="filters">
          <div className="search-box"><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submitSearch(); } }} aria-label="搜索租户名称或租户 ID" placeholder="名称或租户 ID（服务端搜索）" /></div>
          <button className="button ghost" onClick={() => submitSearch()}>搜索</button>
        </div>
      </div>
      {loading ? <div className="loading">加载中…</div> : <div className="table-wrap"><table>
        <thead><tr><th>租户</th><th>租户 ID</th><th>部门 / 人员</th><th>状态</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {items.map(tenant => <tr key={tenant.id}>
            <td><button className="row-link" disabled={busy || opening} onClick={() => void open(tenant)}>{tenant.name}</button><small className="table-sub">开通于 {formatTime(tenant.created_at)}</small></td>
            <td><code>{tenant.code || '—'}</code></td>
            <td>{tenant.organization_count} 个部门 · {tenant.person_count} 人</td>
            <td><StatusPill disabled={tenant.disabled} /></td>
            <td className="align-right">
              <button className={`text-action ${tenant.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={e => { e.stopPropagation(); void setStatus(tenant, !tenant.disabled); }}>
                {tenant.disabled ? '恢复服务' : '停用租户'}
              </button>
            </td>
          </tr>)}
        </tbody>
      </table>{items.length === 0 && <Empty text={submittedQuery ? "没有匹配的租户" : "还没有租户，先在上方创建一个。"} />}</div>}
      <Pagination page={page} total={total} pageSize={pageSize} onChange={setPage} unit="个租户" />
    </section>
    {/* key 按租户隔离弹窗表单：连续打开不同租户时不会复用上一个租户的账号/密码输入。 */}
    {detail && <TenantAdminDialog key={detail.id} token={token} tenant={detail} onClose={closeDetail} onChanged={refreshDetail} />}
    {confirmNode}
  </>;
}

function TenantAdminDialog({ token, tenant, onClose, onChanged }: { token: string; tenant: PlatformTenantDetail; onClose: () => void; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { confirm, confirmNode } = useConfirmDialog();
  async function cancelTenant() {
    if (!tenant.code) return;
    const answer = await confirm({ title: `注销租户「${tenant.name}」？`, body: <><p>该租户下所有身份将失效，租户内容的可见范围将被清除。</p><p>注销后无法恢复。</p></>, requireReason: true, reasonLabel: '注销原因', confirmText: '确认注销', danger: true, typedConfirmation: tenant.name });
    if (!answer?.reason) return;
    setBusy(true); setError('');
    try { await api.post(`/platform/organization-recovery/${encodeURIComponent(tenant.code)}/cancel`, { reason: answer.reason, confirmed: true }, token); await onChanged(); onClose(); }
    catch (err) { setError(err instanceof Error ? err.message : '注销失败'); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="edit-modal tenant-detail-modal" role="dialog" aria-modal="true" aria-labelledby="tenant-detail-title">
      {confirmNode}
      <div className="modal-head"><div><p className="eyebrow">租户详情 · {tenant.code}</p><h2 id="tenant-detail-title">{tenant.name}</h2></div><button className="icon-button" aria-label="关闭" onClick={onClose}>×</button></div>
      <ErrorBar message={error} onClose={() => setError('')} />
      <div className="detail-grid"><div><span>服务状态</span><StatusPill disabled={tenant.disabled} /></div><div><span>部门 / 人员</span>{tenant.organization_count} / {tenant.person_count}</div></div>
      <TenantAdministrators token={token} tenantId={tenant.id} code={tenant.code} disabled={tenant.disabled} />
      <div className="tenant-detail-footer"><button type="button" className="text-action danger-action" disabled={busy || tenant.disabled || !tenant.code} onClick={() => void cancelTenant()}>注销租户</button><button type="button" className="button ghost" onClick={onClose}>关闭</button></div>
    </div>
  </div>;
}
