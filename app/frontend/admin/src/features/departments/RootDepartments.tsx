import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
type Tenant = { tenantId: number; code: string; name: string };
export function RootDepartments({ token, onChanged }: { token: string; onChanged: () => Promise<void> }) {
  const [tenants, setTenants] = useState<Tenant[]>([]); const [tenant, setTenant] = useState('');
  const [name, setName] = useState(''); const [number, setNumber] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  useEffect(() => { let active = true; api.get<Tenant[]>('/me/tenant-administrators', token).then(rows => { if (active) { setTenants(rows); setTenant(rows[0] ? String(rows[0].tenantId) : ''); } }).catch(err => { if (active) setError(err instanceof Error ? err.message : '加载租户身份失败'); }); return () => { active = false; }; }, [token]);
  async function submit(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); setNotice(''); try {
    const result = await api.post<{department_id:number}>(`/department-admin/organizations/${Number(tenant)}/departments`, { name: name.trim(), personnel_number: number.trim(), initial_password: password }, token);
    setNotice(`一级部门已创建，部门 ID：${result.department_id}。请安全告知主管理员租户 ID、部门 ID、工号和初始密码。`); setName(''); setNumber(''); setPassword(''); await onChanged();
  } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); } finally { setBusy(false); } }
  if (!tenants.length && !error) return null;
  return <section className="panel"><div className="panel-head"><h2>创建一级部门</h2></div><ErrorBar message={error} onClose={() => setError('')} />{notice && <p className="modal-hint" role="status" style={{ padding: '0 22px' }}>{notice}</p>}
    {tenants.length > 0 && <form className="organization-create-form" onSubmit={e => void submit(e)}><label>租户<select required value={tenant} onChange={e => setTenant(e.target.value)}>{tenants.map(t => <option key={t.tenantId} value={t.tenantId}>{t.name}（{t.code}）</option>)}</select></label><label>部门名称<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label><label>初始主管理员工号 / 学号<input required maxLength={40} value={number} onChange={e => setNumber(e.target.value)} /></label><label>申领初始密码<input required type="password" autoComplete="new-password" maxLength={72} value={password} onChange={e => setPassword(e.target.value)} /></label><div className="organization-create-actions"><button className="button primary" disabled={busy}>创建一级部门</button></div></form>}</section>;
}
