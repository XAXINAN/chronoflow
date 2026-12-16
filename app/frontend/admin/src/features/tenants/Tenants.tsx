import { TenantAdministrators } from '../departments/TenantAdministrators';
import { useEffect, useRef, useState } from 'react';
import { CreateOrganization } from '../departments/CreateOrganization';
import { PlatformRecovery } from '../departments/PlatformRecovery';
import { useTenantAdminDialog } from '../administrators/useTenantAdminDialog';
import { formatTime } from '../../shared/domain/presentation';
import { usePlatformTenants } from './usePlatformTenants';
import type { PlatformTenant, PlatformTenantDetail } from '../../shared/models/api';
import { Empty, ErrorBar, Metric, Pagination, StatusPill } from '../../shared/components/shell';

// ---------------- 租户 ----------------

export function Tenants({ token }: { token: string }) {
  const { items, page, pageSize, total, setPage, query, setQuery, submittedQuery, submitSearch, loading, error, setError, detail, busy, opening, reload, open, setStatus, refreshDetail, closeDetail, confirmNode } = usePlatformTenants();
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const recoveryRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (recoveryCode) recoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [recoveryCode]);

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
        <thead><tr><th>租户</th><th>租户 ID</th><th>管理模式</th><th>部门 / 人员</th><th>状态</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {items.map(tenant => <tr key={tenant.id}>
            <td><button className="row-link" disabled={busy || opening} onClick={() => void open(tenant)}>{tenant.name}</button><small className="table-sub">开通于 {formatTime(tenant.created_at)}</small></td>
            <td><code>{tenant.code || '—'}</code></td>
            <td>{tenant.department_model ? '部门管理' : '租户管理员'}</td>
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
    {detail && <TenantAdminDialog key={detail.id} token={token} tenant={detail} onClose={closeDetail} onChanged={refreshDetail} onRecovery={code => { closeDetail(); if (recoveryCode === code) recoveryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); else setRecoveryCode(code); }} />}
    {recoveryCode && <div ref={recoveryRef}><PlatformRecovery key={recoveryCode} token={token} initialCode={recoveryCode} /></div>}
    {confirmNode}
  </>;
}

function TenantAdminDialog({ token, tenant, onClose, onChanged, onRecovery }: { token: string; tenant: PlatformTenantDetail; onClose: () => void; onChanged: () => Promise<void>; onRecovery: (code: string) => void }) {
  const { username, setUsername, password, setPassword, busy, error, setError, submit, existing } = useTenantAdminDialog({ tenant, onClose, onChanged });

  return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="edit-modal">
      <div className="modal-head"><div><p className="eyebrow">{tenant.code}</p><h2>{tenant.name}</h2></div><button className="icon-button" onClick={onClose}>×</button></div>
      <ErrorBar message={error} onClose={() => setError('')} />
      <div className="detail-grid">
        <div><span>服务状态</span><StatusPill disabled={tenant.disabled} /></div>
        <div><span>部门 / 人员</span>{tenant.organization_count} / {tenant.person_count}</div>
        {!tenant.department_model && <><div><span>已绑定账号</span>{tenant.bound_persons}</div><div><span>待审核申请</span>{tenant.pending_requests}</div></>}
      </div>
      {tenant.department_model ? <><TenantAdministrators token={token} tenantId={tenant.id} code={tenant.code} disabled={tenant.disabled} /><div className="modal-actions"><button className="button ghost" disabled={!tenant.code || tenant.disabled} onClick={() => { if (tenant.code) onRecovery(tenant.code); }}>旧租户主管理员恢复</button></div></> : existing ? <p className="modal-hint">首位租户管理员：{existing.username}{existing.disabled ? '（已停用）' : ''}</p> : <>
        <p className="modal-hint">该租户还没有租户管理员。创建后请通过安全渠道告知对方初始密码，首次使用后应尽快修改。</p>
        <label>管理员账号<input value={username} onChange={e => setUsername(e.target.value)} placeholder="至少 3 个字符" autoComplete="off" /></label>
        <label>初始密码<input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="至少 12 位" autoComplete="new-password" /></label>
        <div className="modal-actions"><button className="button ghost" onClick={onClose}>取消</button><button className="button primary" disabled={busy} onClick={() => void submit()}>创建租户管理员</button></div>
    </>}
    </div>
  </div>;
}
