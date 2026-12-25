import { Eye, EyeOff } from 'lucide-react';
import { useConfirmDialog } from '../../shared/components/confirm';
import { Modal } from '../../shared/components/modal';
import { EmptyOrError, ErrorBar, Pagination, StatusPill } from '../../shared/components/shell';
import { roleLabel } from '../../shared/domain/presentation';
import type { AdminMe, PlatformAdmin } from '../../shared/models/api';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_USERNAME_MIN_LENGTH,
  canChangeAdminStatus,
  requiresTypedConfirmation,
} from './adminRules';
import { useAdmins } from './useAdmins';

// ---------------- 管理员 ----------------

export function Admins({ me }: { me: AdminMe }) {
  const { items, total, page, setPage, pageSize, loading, busy, error, setError, creating, setCreating, username, setUsername, password, setPassword, showPassword, setShowPassword, close, create, setStatus, reload } = useAdmins();
  const { confirm, confirmNode } = useConfirmDialog();

  async function toggle(item: PlatformAdmin) {
    const disabling = !item.disabled;
    const result = await confirm({
      title: disabling ? `停用管理员「${item.username}」？` : `恢复管理员「${item.username}」？`,
      body: disabling
        ? <p>停用后该账号将立即失去平台管理后台的访问权限，无法再登录。此操作会写入审计日志。</p>
        : <p>恢复后该账号可重新登录平台管理后台。此操作会写入审计日志。</p>,
      requireReason: true,
      reasonLabel: `${disabling ? '停用' : '恢复'}原因（必填，将写入审计）`,
      confirmText: disabling ? '确认停用' : '确认恢复',
      danger: disabling,
      typedConfirmation: requiresTypedConfirmation(item, disabling) ? item.username : undefined,
    });
    if (!result?.reason) return;
    await setStatus(item, disabling, result.reason);
  }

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
              <td>{roleLabel(item.role)}</td>
              <td><StatusPill disabled={item.disabled} /></td>
              <td className="align-right">{canChangeAdminStatus(me, item) && <button className={`text-action ${item.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={() => void toggle(item)}>{item.disabled ? '恢复' : '停用'}</button>}</td>
            </tr>)}</tbody>
          </table></div>
        </EmptyOrError>}
      <Pagination page={page} total={total} pageSize={pageSize} onChange={setPage} unit="名管理员" disabled={loading} hideWhenSinglePage />
    </section>
    {creating && <Modal title="创建管理员" compact busy={busy} onClose={close}>
      <ErrorBar message={error} onClose={() => setError('')} />
      <form onSubmit={e => { e.preventDefault(); void create(); }}>
        <label>账号<input value={username} onChange={e => setUsername(e.target.value)} minLength={ADMIN_USERNAME_MIN_LENGTH} maxLength={80} autoComplete="off" required /></label>
        <label htmlFor="new-admin-password">初始密码</label><div className="password-wrap"><input id="new-admin-password" value={password} onChange={e => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} minLength={ADMIN_PASSWORD_MIN_LENGTH} maxLength={256} autoComplete="new-password" required /><button type="button" className="password-toggle" aria-label={showPassword ? '隐藏密码' : '显示密码'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        <div className="modal-actions"><button type="button" className="button ghost" disabled={busy} onClick={close}>取消</button><button className="button primary" disabled={busy}>{busy ? '创建中…' : '创建'}</button></div>
      </form>
    </Modal>}
    {confirmNode}
  </>;
}
