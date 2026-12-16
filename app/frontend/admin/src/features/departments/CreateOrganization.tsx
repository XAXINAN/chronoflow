import { useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
export function CreateOrganization({ token, onCreated }: { token: string; onCreated: () => void }) {
  const [name, setName] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [created, setCreated] = useState<{code:string} | null>(null);
  async function create(e: React.FormEvent) { e.preventDefault(); setError(''); setCreated(null); setBusy(true); try {
    const result = await api.post<{code:string}>('/platform/tenants', { name: name.trim() }, token);
    setCreated(result); onCreated(); setName('');
  } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); } finally { setBusy(false); } }
  return <><ErrorBar message={error} onClose={() => setError('')} />
    {created && <section className="panel" role="status"><div className="form-row">租户已创建，租户 ID：<code>{created.code}</code>。请在列表中指定租户管理员。</div></section>}
    <section className="panel"><div className="panel-head"><div><h2>创建租户</h2><p>为学校或其他单位开通独立的管理空间。</p></div></div><form className="tenant-create-inline" onSubmit={e => void create(e)}>
      <label>租户名称<input placeholder="例如：杭州第一中学" required minLength={2} maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <div><button className="button primary" disabled={busy}>{busy ? '创建中…' : '创建租户'}</button></div>
    </form></section></>;
}
