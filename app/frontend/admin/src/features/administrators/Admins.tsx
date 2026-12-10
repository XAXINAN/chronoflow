import { Eye, EyeOff } from 'lucide-react';
import type { AdminMe } from '../../shared/models/api';
import { Empty, EmptyOrError, ErrorBar, StatusPill } from '../../shared/components/shell';

// ---------------- 管理员 ----------------

import { useAdmins } from './useAdmins';
export function Admins({ me }: { me: AdminMe }) {
  const { items, loading, busy, error, setError, creating, setCreating, username, setUsername, password, setPassword, showPassword, setShowPassword, close, create, toggle, reload, confirmNode } = useAdmins({ me });

  return <>
    {!creating && <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />}
    <section className="panel">
      <div className="panel-head"><h2>平台管理员</h2><button className="button primary" onClick={() => { setError(''); setCreating(true); }}>创建管理员</button></div>
      {loading
        ? <div className="loading">加载中…</div>
        : <EmptyOrError error={error} empty={items.length === 0} emptyText="暂无管理员">
          <div className="table-wrap"><table>
            <thead><tr><th scope="col">账号</th><th scope="col">角色</th><th scope="col">状态</th><th scope="col" className="align-right">操作</th></tr></thead>
            <tbody>{items.map(item => <tr key={item.id}>
              <td><b>{item.username}</b>{item.id === me.id && <span className="tag">当前账号</span>}</td>
              <td>{ROLE_LABELS[item.role] ?? <span className="subtle">{item.role}</span>}</td>
              <td><StatusPill disabled={item.disabled} /></td>
              <td className="align-right">{item.id !== me.id && <button className={`text-action ${item.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={() => void toggle(item)}>{item.disabled ? '恢复' : '停用'}</button>}</td>
            </tr>)}</tbody>
          </table></div>
        </EmptyOrError>}
    </section>
    {creating && <div className="modal-backdrop" onMouseDown={e => { if (!busy && e.target === e.currentTarget) close(); }}><div className="edit-modal compact" role="dialog" aria-modal="true" aria-labelledby="create-admin-title">
      <div className="modal-head"><h2 id="create-admin-title">创建管理员</h2><button className="icon-button" aria-label="关闭" disabled={busy} onClick={close}>×</button></div>
      <ErrorBar message={error} onClose={() => setError('')} />
      <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <label>账号<input value={username} onChange={e => setUsername(e.target.value)} minLength={3} maxLength={80} autoComplete="off" required /></label>
        <label htmlFor="new-admin-password">初始密码</label><div className="password-wrap"><input id="new-admin-password" value={password} onChange={e => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} minLength={12} maxLength={256} autoComplete="new-password" required /><button type="button" className="password-toggle" aria-label={showPassword ? '隐藏密码' : '显示密码'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        <div className="modal-actions"><button type="button" className="button ghost" disabled={busy} onClick={close}>取消</button><button className="button primary" disabled={busy}>{busy ? '创建中…' : '创建'}</button></div>
      </form>
    </div></div>}
    {confirmNode}
  </>;
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: '超级管理员',
  platform_admin: '平台管理员',
  tenant_admin: '租户管理员',
  department_admin: '部门管理员',
};
