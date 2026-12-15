import { useOrganizationMembers } from './useOrganizationMembers';
import { ChevronRight, UserPlus } from 'lucide-react';
import type { Organization } from '../../shared/models/api';
import { Empty, ErrorBar, Metric } from '../../shared/components/shell';
import { useOrganizations } from './useOrganizations';

// ---------------- 组织架构 ----------------

export function Organizations({ token }: { token: string }) {
  const { orgs, scope, loading, error, setError, name, setName, parentId, setParentId, editing, setEditing, busy, selectedId, setSelectedId, reload, tree, create, saveEdit, toggle } = useOrganizations();

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <div className="metrics">
      <Metric label="组织总数" value={orgs.length} />
      <Metric label="顶层组织" value={orgs.filter(o => o.parent_id === null).length} />
      <Metric label="已停用" value={orgs.filter(o => o.disabled).length} />
    </div>
    {scope === 'all' && <section className="panel">
      <div className="panel-head"><div><h2>新建组织</h2></div></div>
      <div className="form-row">
        <input value={name} onChange={e => setName(e.target.value)} placeholder="组织名称，例如 计算机学院" maxLength={80} />
        <select value={parentId} onChange={e => setParentId(e.target.value)}>
          <option value="">（顶层组织）</option>
          {tree.map(node => <option key={node.org.id} value={node.org.id}>{'　'.repeat(node.depth)}{node.org.name}</option>)}
        </select>
        <button className="button primary" disabled={busy} onClick={() => void create()}>创建</button>
      </div>
    </section>}
    <div className="organization-layout"><section className="panel organization-tree-panel">
      <div className="panel-head"><div><h2>组织树</h2></div></div>
      {loading ? <div className="loading">加载中…</div> : tree.length === 0 ? <Empty text="还没有组织，先创建顶层组织。" /> : <ul className="org-tree">
        {tree.map(({ org, depth }) => <li key={org.id} style={{ paddingLeft: 16 + depth * 24 }}>
          <div className="org-row">
            <div className="org-name">
              {depth > 0 && <ChevronRight size={14} />}
              <button className={`org-select ${selectedId === org.id ? 'selected' : ''}`} aria-current={selectedId === org.id ? 'true' : undefined} onClick={() => setSelectedId(org.id)}>{org.name}</button>
              {org.disabled && <span className="tag">已停用</span>}
            </div>
            <div className="org-meta">{org.member_count} 人 · {org.manager_count} 位负责人</div>
            {scope === 'all' && <div className="org-actions">
              <button className="text-action" disabled={busy} onClick={() => setEditing({ id: org.id, name: org.name, parentId: org.parent_id ? String(org.parent_id) : '' })}>编辑 / 移动</button>
              <button className={`text-action ${org.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={() => void toggle(org)}>{org.disabled ? '恢复' : '停用'}</button>
            </div>}
          </div>
        </li>)}
      </ul>}
    </section>
    {selectedId !== null && orgs.find(org => org.id === selectedId) && <OrganizationMembers key={selectedId} org={orgs.find(org => org.id === selectedId)!} orgs={orgs} onChanged={reload} />}
    </div>
    {editing && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setEditing(null)}>
      <div className="edit-modal compact">
        <div className="modal-head"><div><p className="eyebrow">编辑组织</p><h2>{editing.name}</h2></div><button className="icon-button" onClick={() => setEditing(null)}>×</button></div>
        <label>名称<input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} maxLength={80} /></label>
        <label>上级组织<select value={editing.parentId} onChange={e => setEditing({ ...editing, parentId: e.target.value })}>
          <option value="">（顶层组织）</option>
          {tree.filter(node => node.org.id !== editing.id).map(node => <option key={node.org.id} value={node.org.id}>{'　'.repeat(node.depth)}{node.org.name}</option>)}
        </select></label>
        <p className="modal-hint">移动后，负责人与成员的可见范围会按新层级重新计算；不能移动到自身或自己的下级。</p>
        <div className="modal-actions"><button className="button ghost" onClick={() => setEditing(null)}>取消</button><button className="button primary" disabled={busy} onClick={() => void saveEdit()}>保存</button></div>
      </div>
    </div>}
      </>;
}

function OrganizationMembers({ org, orgs, onChanged }: { org: Organization; orgs: Organization[]; onChanged: () => Promise<void> }) {
  const { members, total, page, setPage, loading, busy, error, setError, adding, setAdding, query, setQuery, results, searched, setSearched, searchTotal, search, add, changeMembership, parent, children, confirmNode } = useOrganizationMembers({ org, orgs, onChanged });

  return <section className="panel organization-detail">
    <div className="panel-head"><div><p className="eyebrow">{parent ? `${parent.name} / 组织` : '顶层组织'}</p><h2>{org.name} {org.disabled && <span className="tag">已停用</span>}</h2></div><button className="button primary" disabled={org.disabled} onClick={() => { setAdding(true); setError(''); }}> <UserPlus size={16} /> 添加直属人员</button></div>
    <div className="organization-summary"><div><strong>{total}</strong><span>直属人员</span></div><div><strong>{org.manager_count}</strong><span>直属负责人</span></div><div><strong>{children.length}</strong><span>直接下级组织</span></div></div>
    <div className="organization-members-heading"><div><h3>直属人员</h3><p>不包含仅加入下级组织的人员。</p></div></div>
    <div className="organization-error"><ErrorBar message={error} onClose={() => setError('')} /></div>
    {loading ? <div className="loading">加载成员中…</div> : members.length === 0 ? <Empty text="暂无直属人员，可从人员名单中添加。" /> : <div className="table-wrap"><table><thead><tr><th>姓名 / 学号或工号</th><th>本组织角色</th><th>账号状态</th><th className="align-right">操作</th></tr></thead><tbody>
      {members.map(person => { const membership = person.memberships.find(item => item.organization_id === org.id); return <tr key={person.id}><td><b>{person.name}</b><small className="table-sub">{person.personnel_number}</small></td><td><select className="inline-select" aria-label={`${person.name}在${org.name}的角色`} disabled={busy || !membership} value={membership?.role || 'member'} onChange={e => void changeMembership(person, e.target.value as 'member' | 'manager')}><option value="member">普通成员</option><option value="manager">组织负责人</option></select></td><td>{person.binding_state === 'bound' ? '已绑定' : person.binding_state === 'pending' ? '待审核' : '未绑定'}</td><td className="align-right"><button className="text-action danger-action" disabled={busy} onClick={() => void changeMembership(person, 'remove')}>移出组织</button></td></tr>; })}
    </tbody></table></div>}
    {total > 50 && <div className="pagination"><span>共 {total} 人 · 第 {page} / {Math.ceil(total / 50)} 页</span><button className="button ghost" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}>上一页</button><button className="button ghost" disabled={page * 50 >= total || loading} onClick={() => setPage(page + 1)}>下一页</button></div>}
    {adding && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setAdding(false)}><div className="edit-modal" role="dialog" aria-modal="true" aria-labelledby="add-member-title">
      <div className="modal-head"><div><p className="eyebrow">添加直属人员</p><h2 id="add-member-title">加入「{org.name}」</h2></div><button className="icon-button" aria-label="关闭" onClick={() => setAdding(false)}>×</button></div>
      
      <ErrorBar message={error} onClose={() => setError('')} />
      <form className="member-search" onSubmit={e => { e.preventDefault(); void search(); }}><input value={query} onChange={e => { setQuery(e.target.value); setSearched(false); }} aria-label="姓名或学号 / 工号" placeholder="输入姓名或学号 / 工号" /><button className="button primary" disabled={busy}>搜索</button></form>
      {searched && <div className="member-results">{searchTotal > 50 && <p className="subtle">显示前 50 条结果，请输入更完整的信息缩小范围。</p>}{results.length === 0 ? <Empty text="没有匹配的人员" /> : results.map(person => { const joined = person.memberships.some(item => item.organization_id === org.id); return <div className="member-result" key={person.id}><div><b>{person.name}</b><small>{person.personnel_number}</small></div><button className="button ghost" disabled={busy || joined} onClick={() => void add(person)}>{joined ? '已加入' : '添加'}</button></div>; })}</div>}
      <div className="modal-actions"><button className="button ghost" onClick={() => setAdding(false)}>完成</button></div>
    </div></div>}
    {confirmNode}
  </section>;
}
