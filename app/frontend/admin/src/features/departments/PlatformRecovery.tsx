import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
import { useConfirmDialog } from '../../shared/components/confirm';
import { DepartmentAudit } from './DepartmentAudit';

type Root = { tenantId: number; departmentId: number; publicDepartmentId: number; organizationName: string; departmentName: string; code: string };
type Account = { id: number; personnelNumber: string; role: string; status: string };
type Details = { root: Root; accounts: Account[] };

export function PlatformRecovery({ token, initialCode = '' }: { token: string; initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [data, setData] = useState<Details | null>(null);
  const [number, setNumber] = useState('');
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { confirm, confirmNode } = useConfirmDialog();

  async function load(value = code) {
    const result = await api.get<Details>(`/platform/organization-recovery/${encodeURIComponent(value.trim())}`, token);
    setData(result);
  }

  useEffect(() => {
    if (!initialCode) return;
    let active = true;
    setBusy(true); setError('');
    api.get<Details>(`/platform/organization-recovery/${encodeURIComponent(initialCode.trim())}`, token)
      .then(result => { if (active) setData(result); }).catch(err => { if (active) setError(err instanceof Error ? err.message : '查询失败'); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [initialCode, token]);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setData(null);
    try { await load(); }
    catch (err) { setError(err instanceof Error ? err.message : '查询失败'); }
    finally { setBusy(false); }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!data) return;
    const ok = await confirm({
      title: '创建恢复用管理员账号？',
      body: <>
        <p>{data.root.organizationName} · {data.root.departmentName}</p>
        <p>该账号用于主管理员失联时恢复管理权。请仅在没有可接任的已申领管理员时使用。</p>
      </>,
      requireReason: true,
      reasonLabel: '恢复原因（必填，将记录审计）',
      confirmText: '创建账号',
      danger: true,
    });
    if (!ok) return;

    const why = (ok as { reason?: string }).reason ?? reason.trim();
    setBusy(true); setError('');
    try {
      await api.post(`/platform/organizations/${data.root.tenantId}/departments/${data.root.departmentId}/recovery-admin`,
        { personnel_number: number.trim(), initial_password: password, reason: why, confirmed: true }, token);
      setNumber(''); setPassword('');
      setNotice('已创建恢复用管理员账号，请安全告知申领信息；对方申领后可指定为主管理员。');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
    finally { setBusy(false); }
  }

  async function cancelOrganization() {
    if (!data) return;
    const ok = await confirm({
      title: `注销组织「${data.root.organizationName}」？`,
      body: <>
        <p>该组织下所有部门身份将立即失效，内容与归属会被清除。</p>
        <p><b>此操作不可恢复。</b></p>
      </>,
      requireReason: true,
      reasonLabel: '注销原因（必填，将记录审计）',
      confirmText: '确认注销组织',
      danger: true,
      typedConfirmation: data.root.organizationName,
    });
    if (!ok) return;

    const why = (ok as { reason?: string }).reason ?? reason.trim();
    setBusy(true); setError('');
    try {
      await api.post(`/platform/organization-recovery/${encodeURIComponent(data.root.code)}/cancel`, { reason: why, confirmed: true }, token);
      setNotice('组织已注销。');
      setData(null);
    } catch (err) { setError(err instanceof Error ? err.message : '注销失败'); }
    finally { setBusy(false); }
  }

  async function recover(account: Account) {
    if (!data) return;
    const ok = await confirm({
      title: `将主管理员恢复交接给 ${account.personnelNumber}？`,
      body: <>
        <p>{data.root.organizationName} · {data.root.departmentName}</p>
        <p>交接后对方立即获得该部门主管理员身份及高危操作权限，并记录操作人与时间。</p>
      </>,
      requireReason: true,
      reasonLabel: '恢复原因（必填，将记录审计）',
      confirmText: '确认交接',
      danger: true,
    });
    if (!ok) return;

    const why = (ok as { reason?: string }).reason ?? reason.trim();
    setBusy(true); setError('');
    try {
      await api.post(`/platform/organizations/${data.root.tenantId}/departments/${data.root.departmentId}/primary-recovery/${account.id}`,
        { reason: why, confirmed: true }, token);
      setNotice('主管理员恢复完成。');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : '恢复失败'); }
    finally { setBusy(false); }
  }

  return <>
    {confirmNode}
    <section className="panel">
      <div className="panel-head"><h2>一级部门主管理员恢复</h2></div>
      <ErrorBar message={error} onClose={() => setError('')} />
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={event => void search(event)} className="form-row">
        <input required value={code} onChange={event => setCode(event.target.value)} placeholder="租户 ID" aria-label="租户 ID" />
        <button type="submit" className="button ghost" disabled={busy}>查询</button>
      </form>
      {data && <>
        <h3>{data.root.organizationName} · {data.root.departmentName}（{data.root.publicDepartmentId}）</h3>
        <label>恢复原因<input value={reason} maxLength={500} onChange={event => setReason(event.target.value)} placeholder="例如现任主管理员已离职" /></label>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">工号 / 学号</th><th scope="col">身份</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead>
          <tbody>{data.accounts.map(account => <tr key={account.id}>
            <td>{account.personnelNumber}</td>
            <td>{account.role === 'primary' ? '主管理员' : account.role === 'admin' ? '管理员' : '成员'}</td>
            <td>{account.status === 'active' ? '已申领' : account.status === 'pending' ? '待申领' : '已撤销'}</td>
            <td>{account.role === 'admin' && account.status === 'active' &&
              <button type="button" className="text-action" disabled={busy} onClick={() => void recover(account)}>指定接任</button>}</td>
          </tr>)}</tbody>
        </table></div>

        <form onSubmit={event => void create(event)}>
          <h3>创建恢复用管理员账号</h3>
          <p className="modal-hint">仅当没有可接任的已申领管理员时使用；对方申领后再指定接任。</p>
          <label>工号 / 学号<input required maxLength={40} value={number} onChange={event => setNumber(event.target.value)} /></label>
          <label>初始密码<input required type="password" autoComplete="new-password" maxLength={72} value={password} onChange={event => setPassword(event.target.value)} /></label>
          <button type="submit" className="button primary" disabled={busy}>创建账号</button>
        </form>

        <p><button type="button" className="button ghost danger-action" disabled={busy} onClick={() => void cancelOrganization()}>注销组织</button></p>
      </>}
    </section>
    {/* 按组织隔离审计实例：切换查询对象时卸载旧实例，避免上一组织的在途请求写入新列表。 */}
    {data && <DepartmentAudit key={data.root.code} token={token} path={`/platform/organization-recovery/${encodeURIComponent(data.root.code)}/audit`} />}
  </>;
}
