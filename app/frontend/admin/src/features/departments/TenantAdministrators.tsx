import { useCallback, useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
import { useConfirmDialog } from '../../shared/components/confirm';
type Administrator = { id: number; personnelNumber: string; status: string };
export function TenantAdministrators({ token, tenantId, code, disabled }: { token: string; tenantId: number; code: string | null; disabled: boolean }) {
  const [rows, setRows] = useState<Administrator[]>([]); const [number, setNumber] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const { confirm, confirmNode } = useConfirmDialog(); const path = `/platform/tenants/${tenantId}/claimable-administrators`;
  const load = useCallback(async () => { setRows(await api.get<Administrator[]>(path, token)); }, [path, token]);
  useEffect(() => { let active = true; api.get<Administrator[]>(path, token).then(data => { if (active) setRows(data); }).catch(err => { if (active) setError(err instanceof Error ? err.message : '加载失败'); }); return () => { active = false; }; }, [path, token]);
  async function create(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); setNotice(''); try {
    await api.post(path, { personnel_number: number.trim(), initial_password: password }, token); setNumber(''); setPassword(''); setNotice('已创建待申领身份。请安全告知本人租户 ID、工号和初始密码，7 天内申领。'); await load();
  } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); } finally { setBusy(false); } }
  async function revoke(row: Administrator) { const result = await confirm({ title: `撤销 ${row.personnelNumber} 的租户管理员身份？`, body: <p>撤销后该身份立即失效，可重新指定管理员。</p>, requireReason: true, reasonLabel: '撤销原因', confirmText: '撤销身份', danger: true }); if (!result?.reason) return;
    setBusy(true); setError(''); try { await api.post(`${path}/${row.id}/revoke`, { reason: result.reason }, token); await load(); setNotice('已撤销管理员身份。'); } catch (err) { setError(err instanceof Error ? err.message : '撤销失败'); } finally { setBusy(false); } }
  return <>{confirmNode}<ErrorBar message={error} onClose={() => setError('')} />
    {notice && <div className="tenant-success" role="status">{notice}</div>}
    <section className="tenant-admin-section" aria-labelledby="tenant-admin-title">
      <div className="tenant-section-heading"><div><h3 id="tenant-admin-title">租户管理员</h3><p>申领后可管理租户内的所有部门。</p></div><span className="tenant-count">{rows.filter(row => row.status !== 'revoked').length} 个身份</span></div>
      {rows.length > 0 ? <div className="tenant-admin-list">{rows.map(row => <div className="tenant-admin-row" key={row.id}>
        <div><strong>{row.personnelNumber}</strong><span className={`identity-status identity-status--${row.status}`}>{row.status === 'active' ? '已申领' : row.status === 'pending' ? '待申领' : '已撤销'}</span></div>
        {row.status !== 'revoked' && <button type="button" className="text-action danger-action" disabled={busy || disabled} onClick={() => void revoke(row)}>撤销</button>}
      </div>)}</div> : <div className="tenant-admin-empty">还没有管理员，请在下方指定。</div>}
      <form className="tenant-admin-form" onSubmit={e => void create(e)}><div className="field-split"><label>管理员工号 / 学号<input required maxLength={40} placeholder="输入工号或学号" value={number} onChange={e => setNumber(e.target.value)} /></label><label>申领初始密码<input required type="password" autoComplete="new-password" placeholder="设置初始密码" maxLength={72} value={password} onChange={e => setPassword(e.target.value)} /></label></div>
        <div className="tenant-form-bottom"><p>请将租户 ID {code || '—'}、工号和密码安全告知本人，密码 7 天内有效。</p><button className="button primary" disabled={busy || disabled}>{busy ? '提交中…' : '指定管理员'}</button></div></form>
    </section></>;
}
