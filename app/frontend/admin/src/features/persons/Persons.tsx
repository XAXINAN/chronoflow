import { UserPlus } from 'lucide-react';
import type { TenantPerson } from '../../shared/models/api';
import { Empty, ErrorBar } from '../../shared/components/shell';

// ---------------- 人员 ----------------

import { usePersons } from './usePersons';
export function Persons({ token }: { token: string }) {
  const { persons, page, setPage, total, orgs, query, setQuery, orgFilter, setOrgFilter, binding, setBinding, loading, error, setError, creating, setCreating, detail, closeDetail, busy, reload, create, addToOrg, changeRole, removeMembership, openPerson, confirmNode } = usePersons({ token });

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <section className="panel">
      <div className="panel-head">
        <div><h2>人员名单</h2></div>
        <div className="filters">
          <div className="search-box"><input value={query} onChange={e => setQuery(e.target.value)} aria-label="搜索姓名或学号" placeholder="姓名 / 学号" onKeyDown={e => e.key === 'Enter' && (page === 1 ? void reload() : setPage(1))} /></div><button className="button ghost" onClick={() => page === 1 ? void reload() : setPage(1)}>搜索</button>
          <select className="inline-select" value={orgFilter} onChange={e => (setPage(1), setOrgFilter(e.target.value))}>
            <option value="">全部组织</option>
            {orgs.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
          <select className="inline-select" value={binding} onChange={e => (setPage(1), setBinding(e.target.value))}>
            <option value="all">全部状态</option>
            <option value="bound">已绑定</option>
            <option value="unbound">未绑定</option>
            <option value="pending">待审核</option>
          </select>
          <button className="button primary" onClick={() => setCreating({ name: '', number: '', orgIds: [] })}><UserPlus size={16} /> 添加人员</button>
        </div>
      </div>
      {loading ? <div className="loading">加载中…</div> : <div className="table-wrap"><table>
        <thead><tr><th>姓名 / 学号</th><th>所属组织</th><th>账号</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {persons.map(person => <tr key={person.id}>
            <td><b>{person.name}</b>{person.is_tenant_admin && <span className="tag">租户管理员</span>}<small className="table-sub">{person.personnel_number}{person.disabled ? ' · 已停用' : ''}</small></td>
            <td>{person.memberships.length === 0 ? <span className="subtle">未分配</span> : person.memberships.map(m => <span key={m.id} className={`tag ${m.role === 'manager' ? 'tag-strong' : ''}`}>{m.organization_name}{m.role === 'manager' ? '（负责人）' : ''}</span>)}</td>
            <td>{person.binding_state === 'bound' ? <span className="status"><i />已绑定</span> : person.binding_state === 'pending' ? <span className="status pending"><i />待审核</span> : <span className="subtle">未绑定</span>}</td>
            <td className="align-right"><button className="text-action" onClick={() => void openPerson(person)}>管理</button></td>
          </tr>)}
        </tbody>
      </table>{persons.length === 0 && <Empty text="没有匹配的人员" />}</div>}
    {total > 50 && <div className="pagination"><span>共 {total} 人 · 第 {page} 页</span><button className="button ghost" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>上一页</button><button className="button ghost" disabled={page * 50 >= total || loading} onClick={() => setPage(page + 1)}>下一页</button></div>}
    </section>
    {creating && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setCreating(null)}>
      <div className="edit-modal compact">
        <div className="modal-head"><div><p className="eyebrow">添加人员</p><h2>新建名单记录</h2></div><button className="icon-button" onClick={() => setCreating(null)}>×</button></div>
        <label>姓名<input value={creating.name} onChange={e => setCreating({ ...creating, name: e.target.value })} maxLength={80} /></label>
        <label>学号 / 工号<input value={creating.number} onChange={e => setCreating({ ...creating, number: e.target.value })} maxLength={40} /></label>
        <label>所属组织（可多选）<select multiple value={creating.orgIds.map(String)} onChange={e => setCreating({ ...creating, orgIds: Array.from(e.target.selectedOptions).map(o => Number(o.value)) })}>
          {orgs.filter(o => !o.disabled).map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
        </select></label>
        <div className="modal-actions"><button className="button ghost" onClick={() => setCreating(null)}>取消</button><button className="button primary" disabled={busy} onClick={() => void create()}>保存</button></div>
      </div>
    </div>}
    {detail && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && closeDetail()}>
      <div className="edit-modal">
        <div className="modal-head"><div><p className="eyebrow">{detail.personnel_number}</p><h2>{detail.name}</h2></div><button className="icon-button" onClick={() => closeDetail()}>×</button></div>
        <div className="detail-grid">
          <div><span>账号</span>{detail.account ? `${detail.account.phone_masked}${detail.account.disabled ? '（已限制）' : ''}` : '未绑定'}</div>
          <div><span>角色</span>{detail.is_tenant_admin ? '租户管理员' : '普通成员'}</div>
        </div>
        <h3 className="sub-title">组织归属</h3>
        <p className="modal-hint">仅显示你有管理权限的组织。若该人员还属于其他组织，涉及该人员的修改可能被服务端拒绝。</p>
        {detail.memberships.length === 0 ? <p className="subtle">没有你有管理权限的组织归属。</p> : <div className="table-wrap"><table><thead><tr><th>组织</th><th>角色</th><th className="align-right">操作</th></tr></thead><tbody>
          {detail.memberships.map(m => <tr key={m.id}>
            <td>{m.organization_name}</td>
            <td>
              <select className="inline-select" value={m.role} onChange={e => void changeRole(detail, m.id, e.target.value as 'member' | 'manager')}>
                <option value="member">普通成员</option>
                <option value="manager">组织负责人</option>
              </select>
            </td>
            <td className="align-right"><button className="text-action danger-action" disabled={busy} onClick={() => void removeMembership(detail, m.id)}>移出组织</button></td>
          </tr>)}
        </tbody></table></div>}
        <h3 className="sub-title">加入其他组织</h3>
        <div className="filters">
          {orgs.filter(o => !o.disabled && !detail.memberships.some(m => m.organization_id === o.id)).map(org => (
            <button key={org.id} className="button ghost" disabled={busy} onClick={() => void addToOrg(detail, org.id)}>加入「{org.name}」</button>
          ))}
          {orgs.filter(o => !o.disabled && !detail.memberships.some(m => m.organization_id === o.id)).length === 0 && <span className="subtle">没有可加入的其他组织</span>}
        </div>
        
      </div>
    </div>}
      {confirmNode}
    </>;
}
