import { useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
import { PlatformRecovery } from './PlatformRecovery';

export function CreateOrganization({ token }: { token: string }) {
  const [name, setName] = useState('');
  const [departmentName, setDepartmentName] = useState('');
  const [number, setNumber] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{organization_id:string; department_id:number} | null>(null);
  async function create(e: React.FormEvent) {
    e.preventDefault(); setError(''); setCreated(null); setBusy(true);
    try {
      const result = await api.post<{organization_id:string; department_id:number}>('/platform/organizations', { name: name.trim(), department_name: departmentName.trim(), personnel_number: number.trim(), initial_password: password }, token);
      setCreated(result); setName(''); setDepartmentName(''); setNumber(''); setPassword('');
    } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
    finally { setBusy(false); }
  }
  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    {created && <section className="panel" role="status"><h2>组织已创建</h2><p>组织 ID：<code>{created.organization_id}</code>　一级部门 ID：<code>{created.department_id}</code></p><p>请通过安全渠道将组织 ID、部门 ID、工号和初始密码告知主管理员。初始密码 7 天内有效。</p></section>}
    <section className="panel"><div className="panel-head"><h2>创建组织及一级部门</h2></div>
      <form onSubmit={e => void create(e)}>
        <label>组织名称<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>一级部门名称<input required maxLength={80} value={departmentName} onChange={e => setDepartmentName(e.target.value)} /></label>
        <label>初始主管理员工号 / 学号<input required maxLength={40} value={number} onChange={e => setNumber(e.target.value)} /></label>
        <label>初始密码<input required type="password" autoComplete="new-password" maxLength={72} value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button className="button primary" disabled={busy}>{busy ? '创建中…' : '创建组织'}</button>
      </form>
    </section>
    <PlatformRecovery token={token} />
  </>;
}
