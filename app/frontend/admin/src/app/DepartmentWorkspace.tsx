import { RootDepartments } from '../features/departments/RootDepartments';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Building2, CalendarDays, MessageSquare, ScrollText, ShieldCheck } from 'lucide-react';
import { OrganizationContent } from '../features/departments/OrganizationContent';
import { OrganizationFeedback } from '../features/departments/OrganizationFeedback';
import { MemberImport } from '../features/departments/MemberImport';
import { PersonalPassword } from '../features/departments/PersonalPassword';
import { DepartmentTreeActions } from '../features/departments/DepartmentTreeActions';
import { DepartmentAudit } from '../features/departments/DepartmentAudit';
import { OrganizationNotifications } from '../features/notifications/OrganizationNotifications';
import { useOrganizationNotifications } from '../features/notifications/useOrganizationNotifications';
import { api } from '../shared/services/api';
import { Empty, EmptyOrError, ErrorBar, WorkspaceShell } from '../shared/components/shell';
import { allowedActions, isDestructive, type RowAction } from '../shared/domain/departmentPermissions';
import { useConfirmDialog } from '../shared/components/confirm';
import type { AdminMe } from '../shared/models/api';

type Department = { tenantId: number; organizationCode: string; organizationName: string; id: number; parentId: number | null; name: string; publicDepartmentId: number; highRisk: boolean };
type Account = { id: number; userId: number | null; personnelNumber: string; role: string; status: string; passwordExpiresAt: string | null };
type Section = 'departments' | 'content' | 'feedback' | 'notifications' | 'password' | 'audit';
type Action = 'reset' | 'unbind' | 'revoke';

const ACTION_LABEL: Record<Action, string> = { reset: '重置初始密码', unbind: '强制解绑', revoke: '撤销成员账号' };
const ROLE_LABEL: Record<string, string> = { primary: '主管理员', admin: '管理员', member: '成员' };
const STATUS_LABEL: Record<string, string> = { active: '已申领', pending: '待申领', revoked: '已撤销' };
const TITLES: Record<Section, string> = { departments: '部门管理', content: '组织日程与待办', feedback: '组织反馈', notifications: '站内通知', password: '个人账号密码', audit: '部门审计' };

export function DepartmentWorkspace({ token, me, onLogout }: { token: string; me: AdminMe; onLogout: () => void }) {
  const [section, setSection] = useState<Section>('departments');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [tenantAdminIds, setTenantAdminIds] = useState<number[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [accountData, setAccountData] = useState<{ path: string; rows: Account[] }>({ path: '', rows: [] });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [childName, setChildName] = useState('');
  const [number, setNumber] = useState('');
  const [password, setPassword] = useState('');
  const [form, setForm] = useState<'member' | 'admin' | 'child'>('member');
  const [transferTarget, setTransferTarget] = useState<number | null>(null);
  const [transferCode, setTransferCode] = useState('');
  const [recovery, setRecovery] = useState<{account:Account;reason:string}|null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [accountAction, setAccountAction] = useState<{account:Account; action:Action} | null>(null);
  const [actionCode, setActionCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const current = departments.find(d => d.id === selected);
  const base = current ? `/department-admin/organizations/${current.tenantId}/departments/${current.id}` : '';
  // 成员列表接口是部门资源下的 /accounts；不能直接用部门资源地址取列表。
  const accountsPath = current ? `${base}/accounts` : '';
  const accountScope = section === 'departments' ? accountsPath : '';
  const accountScopeRef = useRef(accountScope);
  const accountRequest = useRef(0);
  const scopeVersion = useRef(0);
  if (accountScopeRef.current !== accountScope) {
    accountScopeRef.current = accountScope;
    accountRequest.current++;
    scopeVersion.current++;
  }
  const accounts = accountScope && accountData.path === accountScope ? accountData.rows : [];
  const isPrimaryHere = !!current && accounts.some(a => a.role === 'primary' && a.userId === me.id);
  const { confirm, confirmNode } = useConfirmDialog();
  // 站内通知入口放在部门工作台：通知由服务端按个人账号（user_id）写入，
  // 不随当前选择的部门变化；账号切换时整个工作台卸载并重新加载，不会串账号。
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const notifications = useOrganizationNotifications({ token, onUnreadChange: setUnreadNotifications });

  const refresh = useCallback(async () => {
    const list = await api.get<Department[]>('/department-admin/departments', token);
    setDepartments(list);
    setSelected(previous => list.some(d => d.id === previous) ? previous : list[0]?.id ?? null);
  }, [token]);
  const loadAccounts = useCallback(async (path: string) => {
    if (path !== accountScopeRef.current) return [];
    const request = ++accountRequest.current;
    const rows = await api.get<Account[]>(path, token);
    if (path === accountScopeRef.current && request === accountRequest.current) setAccountData({ path, rows });
    return rows;
  }, [token]);
  const clearForms = useCallback(() => {
    setNotice(''); setTransferTarget(null); setTransferCode('');
    setAccountAction(null); setActionCode(''); setNewPassword('');
    setRecovery(null); setRecoveryCode('');
  }, []);

  useEffect(() => { let active = true; api.get<{tenantId:number}[]>('/me/tenant-administrators', token).then(rows => { if (active) setTenantAdminIds(rows.map(row => row.tenantId)); }).catch(err => { if (active) setError(err instanceof Error ? err.message : '加载租户身份失败'); }); return () => { active = false; }; }, [token]);
  useEffect(() => { void refresh().catch(err => setError(err instanceof Error ? err.message : '加载失败')); }, [refresh]);
  useEffect(() => {
    if (!accountsPath || section !== 'departments') return;
    let active = true;
    loadAccounts(accountsPath).catch(err => { if (active) setError(err instanceof Error ? err.message : '加载失败'); });
    return () => { active = false; };
  }, [accountsPath, loadAccounts, section]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!current || !number.trim() || !password || (form === 'child' && !childName.trim())) { setError('请填写完整信息'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      if (form === 'child') {
        const result = await api.post<{department_id:number}>(`${base}/children`, { name: childName.trim(), personnel_number: number.trim(), initial_password: password }, token);
        setNotice(`部门创建成功，部门 ID：${result.department_id}。请通过安全渠道告知管理员租户 ID、部门 ID、工号及初始密码。`);
        await refresh();
      } else {
        await api.post(`${base}/accounts`, { personnel_number: number.trim(), initial_password: password, administrator: form === 'admin' }, token);
        setNotice(form === 'admin' ? '管理员账号创建成功，待对方申领后生效。' : '成员账号创建成功，请通过安全渠道告知本人申领信息。');
        await loadAccounts(accountsPath);
      }
      setNumber(''); setPassword(''); setChildName('');
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); }
    finally { setBusy(false); }
  }

  async function changeRole(account: Account) {
    if (!current) return;
    const grant = account.role !== 'admin';
    const verb = grant ? '授予' : '撤销';
    const granted = await confirm({
      title: `${verb} ${account.personnelNumber} 的部门管理员权限？`,
      body: <p>{grant ? '授予后对方可进行日常管理；高危操作仍仅限主管理员。' : '撤销后对方保留本部门普通成员身份，不会解绑账号。'}</p>,
      confirmText: `${verb}权限`,
      danger: !grant,
    });
    if (!granted) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api.patch(`${base}/accounts/${account.id}/administrator`, { administrator: grant }, token);
      await loadAccounts(accountsPath);
      setNotice(`已${verb} ${account.personnelNumber} 的管理员权限。`);
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); }
    finally { setBusy(false); }
  }

  /** 行内操作按钮：只渲染 allowActions 返回的动作，杜绝 UI 与服务端规则分叉。 */
  function renderRowAction(action: RowAction, account: Account) {
    const handle = () => {
      if (action.kind === 'grant-admin' || action.kind === 'revoke-admin') void changeRole(account);
      else if (action.kind === 'transfer-primary') void requestTransfer(account);
      else void requestAccountAction(account, action.action);
    };
    return <button
      key={action.kind}
      className={`text-action ${isDestructive(action.kind) ? 'danger-action' : ''}`}
      disabled={busy}
      onClick={handle}
    >{action.label}</button>;
  }

  async function requestTransfer(account: Account) {
    if (!current) return;
    const scope = scopeVersion.current;
    const proceed = await confirm({
      title: `将主管理员身份交接给 ${account.personnelNumber}？`,
      body: <p>交接后你将降为普通管理员，失去高危操作权限；对方获得主管理员身份及高危操作权限。下一步需要你个人账号的短信验证码。</p>,
      confirmText: '发送验证码',
      danger: true,
    });
    if (!proceed || scope !== scopeVersion.current) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api.post(`${base}/primary-transfer/${account.id}/request-code`, undefined, token);
      if (scope !== scopeVersion.current) return;
      setTransferTarget(account.id); setTransferCode(''); setNotice('验证码已发送到你的个人账号手机号。');
    } catch (err) { if (scope === scopeVersion.current) setError(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setBusy(false); }
  }

  async function transfer() {
    if (!current || !transferTarget || !transferCode.trim()) { setError('请输入短信验证码'); return; }
    setBusy(true); setError('');
    try {
      await api.post(`${base}/primary-transfer/${transferTarget}`, { code: transferCode.trim() }, token);
      setTransferTarget(null); setTransferCode(''); setNotice('主管理员交接成功。');
      await loadAccounts(accountsPath); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '交接失败'); }
    finally { setBusy(false); }
  }

  async function requestAccountAction(account: Account, action: Action) {
    if (!current) return;
    const scope = scopeVersion.current;
    const proceed = await confirm({
      title: `对 ${account.personnelNumber} 执行「${ACTION_LABEL[action]}」？`,
      body: <>
        <p>目标：{current.organizationName} · {current.name} · {account.personnelNumber}</p>
        <p>该操作属于危险操作，需通过你个人账号的短信验证码再次确认，并会记录审计。</p>
      </>,
      confirmText: '发送验证码',
      danger: true,
    });
    if (!proceed || scope !== scopeVersion.current) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await api.post(`${base}/accounts/${account.id}/${action}/request-code`, undefined, token);
      if (scope !== scopeVersion.current) return;
      setAccountAction({ account, action }); setActionCode(''); setNewPassword(''); setNotice('验证码已发送到你的个人账号手机号。');
    } catch (err) { if (scope === scopeVersion.current) setError(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setBusy(false); }
  }

  async function executeAccountAction() {
    if (!current || !accountAction || !actionCode.trim() || (accountAction.action === 'reset' && !newPassword)) { setError('请填写验证码和必要信息'); return; }
    const { account, action } = accountAction;
    setBusy(true); setError('');
    try {
      await api.post(`${base}/accounts/${account.id}/${action}`, { code: actionCode.trim(), initial_password: action === 'reset' ? newPassword : null }, token);
      setAccountAction(null); setActionCode(''); setNewPassword('');
      setNotice(action === 'reset' ? '初始密码已重置（7 天内有效），请安全交给成员。' : action === 'revoke' ? '成员账号已撤销。' : '账号已解绑，重置初始密码后可重新申领。');
      await loadAccounts(accountsPath);
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); }
    finally { setBusy(false); }
  }

  async function requestRecovery(account: Account) {
    if (!current) return;
    const scope = scopeVersion.current;
    const answer = await confirm({
      title: `恢复 ${current.name} 的主管理员身份？`,
      body: <p>将主管理员身份恢复交接给 {account.personnelNumber}。此操作属于高危操作，需填写原因并会记录审计。</p>,
      requireReason: true,
      reasonLabel: '恢复原因（必填，将记录到审计）',
      confirmText: '发送验证码',
      danger: true,
    });
    if (!answer?.reason || scope !== scopeVersion.current) return;
    const reason = answer.reason;
    setBusy(true); setError(''); setNotice('');
    try {
      await api.post(`${base}/primary-recovery/${account.id}/request-code`, { reason: reason.trim() }, token);
      if (scope !== scopeVersion.current) return;
      setRecovery({ account, reason: reason.trim() }); setRecoveryCode(''); setNotice('验证码已发送到你的个人账号手机号。');
    } catch (err) { if (scope === scopeVersion.current) setError(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setBusy(false); }
  }

  async function confirmRecovery() {
    if (!current || !recovery || !recoveryCode.trim()) { setError('请输入短信验证码'); return; }
    setBusy(true); setError('');
    try {
      await api.post(`${base}/primary-recovery/${recovery.account.id}`, { reason: recovery.reason, code: recoveryCode.trim(), confirmed: true }, token);
      await loadAccounts(accountsPath); setRecovery(null); setRecoveryCode(''); setNotice('主管理员恢复完成。'); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '恢复失败'); }
    finally { setBusy(false); }
  }

  return <WorkspaceShell title={TITLES[section]} workspaceLabel="管理工作台" username={me.username} roleLabel="租户 / 部门管理员"
    nav={[
      { id: 'departments', label: '部门管理', icon: <Building2 size={18} /> },
      { id: 'content', label: '组织日程与待办', icon: <CalendarDays size={18} /> },
      { id: 'feedback', label: '组织反馈', icon: <MessageSquare size={18} /> },
      { id: 'notifications', label: '站内通知', icon: <Bell size={18} />, badge: unreadNotifications },
      { id: 'password', label: '个人账号密码', icon: <Building2 size={18} /> },
      { id: 'audit', label: '部门审计', icon: <ScrollText size={18} /> },
    ]} active={section} onNavigate={id => { clearForms(); setSection(id as Section); }} onLogout={onLogout}>
    <ErrorBar message={error} onClose={() => setError('')} />
    {notice && <div className="alert" role="status"><span>{notice}</span><button aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
    {section === 'departments' && <RootDepartments token={token} onChanged={refresh} />}
    {section === 'password' && <PersonalPassword token={token} />}
    {section !== 'password' && section !== 'notifications' && <section className="panel">
      <div className="panel-head"><h2>选择部门</h2><p>可选择任一有权管理的部门；选择部门只是选择操作对象，不改变登录账号。</p></div>
      {departments.length ? <div style={{ padding: '16px 22px' }}>
        <select aria-label="选择部门" value={selected ?? ''} onChange={e => { setSelected(Number(e.target.value)); setForm('member'); setNumber(''); setPassword(''); setChildName(''); setError(''); clearForms(); }}>
          {departments.map(d => <option key={d.id} value={d.id}>{d.organizationName} · {d.name}（{d.organizationCode} / {d.publicDepartmentId}）</option>)}
        </select>
        {current && <p className="subtle" style={{ marginTop: 10 }}>
          {current.highRisk ? '你可在本部门及其所有下级部门执行高危操作。' : '你是后增加的管理员：可进行日常管理，高危操作仅限主管理员。'}
        </p>}
      </div> : <Empty text="当前没有可管理的部门。若组织已注销，你仍可在「站内通知」查看相关通知。" />}
    </section>}
    {current && section === 'audit' && <DepartmentAudit key={current.tenantId} token={token} path={`/department-admin/organizations/${current.tenantId}/audit`} />}
    {current && section === 'feedback' && <OrganizationFeedback key={current.tenantId} token={token} tenant={current.tenantId} />}
    {section === 'notifications' && <OrganizationNotifications controller={notifications} />}
    {current && section === 'content' && <OrganizationContent key={current.tenantId} token={token} tenant={current.tenantId} departments={departments} />}
    {current && section === 'departments' && <>
      <DepartmentTreeActions key={current.id} token={token} current={current} departments={departments} tenantAdmin={tenantAdminIds.includes(current.tenantId)} onChanged={refresh} />
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>创建部门或账号</h2></div>
        <div className="form-row" style={{ padding: '16px 22px 0' }}>
          <button className={`button ${form === 'member' ? 'primary' : 'ghost'}`} onClick={() => setForm('member')}>创建成员</button>
          {current.highRisk && <button className={`button ${form === 'admin' ? 'primary' : 'ghost'}`} onClick={() => setForm('admin')}>创建管理员</button>}
          <button className={`button ${form === 'child' ? 'primary' : 'ghost'}`} onClick={() => setForm('child')}>创建下级部门</button>
        </div>
        <form onSubmit={e => void submit(e)} style={{ padding: '16px 22px 22px' }}>
          {form === 'child' && <label>部门名称<input required maxLength={80} value={childName} onChange={e => setChildName(e.target.value)} /></label>}
          <label>{form === 'child' ? '初始主管理员工号 / 学号' : '工号 / 学号'}<input required maxLength={40} value={number} onChange={e => setNumber(e.target.value)} /></label>
          <label>初始密码<input required type="password" maxLength={72} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
          <p className="modal-hint">初始密码有效期为 7 天，申领后失效；同一部门内工号/学号不得重复。{form === 'admin' && ' 创建管理员账号属于高危操作。'}</p>
          <button className="button primary" disabled={busy || (form === 'admin' && !current.highRisk)}>{busy ? '提交中…' : '创建'}</button>
        </form>
      </section>
      <MemberImport key={current.id} token={token} tenant={current.tenantId} department={current.id} onImported={async () => { await loadAccounts(accountsPath); }} />
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>部门账号</h2><p>主管理员始终唯一；撤销管理员权限不会解绑成员身份。</p></div>
        <div className="table-wrap"><table><thead><tr><th>工号 / 学号</th><th>身份</th><th>状态</th><th>凭证有效期</th><th className="actions">操作</th></tr></thead><tbody>
          {accounts.map(a => {
            return <tr key={a.id}>
              <td>{a.personnelNumber}</td>
              <td>{ROLE_LABEL[a.role] ?? a.role}</td>
              <td>{STATUS_LABEL[a.status] ?? a.status}</td>
              <td>{a.passwordExpiresAt ? new Date(a.passwordExpiresAt).toLocaleString('zh-CN') : '—'}</td>
              <td className="actions">
                {allowedActions(a, { highRisk: current.highRisk, isPrimaryHere }).map(action => renderRowAction(action, a))}
                {a.role === 'admin' && a.status === 'active' && !isPrimaryHere && current.highRisk && (current.parentId !== null || tenantAdminIds.includes(current.tenantId)) && <button className="text-action" disabled={busy} onClick={() => void requestRecovery(a)}>恢复主管理员</button>}
              </td>
            </tr>;
          })}
        </tbody></table>
        {recovery && <div style={{ padding: '16px 22px' }}><p>恢复原因：{recovery.reason}；接任人：{recovery.account.personnelNumber}</p><div className="form-row"><input aria-label="恢复验证码" placeholder="短信验证码" value={recoveryCode} onChange={e => setRecoveryCode(e.target.value)} /><button className="button primary" disabled={busy} onClick={() => void confirmRecovery()}>确认恢复</button><button className="button ghost" onClick={() => setRecovery(null)}>取消</button></div></div>}
        {accountAction && <div style={{ padding: '16px 22px' }}><p>{ACTION_LABEL[accountAction.action]} · 目标：{current.organizationName} · {current.name} · {accountAction.account.personnelNumber}</p><div className="form-row"><input aria-label="操作验证码" placeholder="短信验证码" value={actionCode} onChange={e => setActionCode(e.target.value)} />{accountAction.action === 'reset' && <input type="password" autoComplete="new-password" placeholder="新初始密码" value={newPassword} onChange={e => setNewPassword(e.target.value)} />}<button className="button primary" disabled={busy} onClick={() => void executeAccountAction()}>确认操作</button><button className="button ghost" onClick={() => { setAccountAction(null); setNewPassword(''); }}>取消</button></div></div>}
        {transferTarget !== null && <div style={{ padding: '16px 22px' }}><div className="form-row"><input aria-label="交接验证码" placeholder="短信验证码" value={transferCode} onChange={e => setTransferCode(e.target.value)} /><button className="button primary" disabled={busy} onClick={() => void transfer()}>确认交接</button><button className="button ghost" onClick={() => setTransferTarget(null)}>取消</button></div></div>}
        {!accounts.length && <Empty text="该部门暂无账号。" />}
        </div>
        <p className="privacy-note" style={{ padding: '15px 22px' }}><ShieldCheck size={14} /> 增加或撤销管理员、重置管理员凭证、解绑、删除部门均属高危操作，仅主管理员可在其管理范围内执行，并记录审计。</p>
      </section>
    </>}
    {confirmNode}
  </WorkspaceShell>;
}
