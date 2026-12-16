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
  return <>{confirmNode}<ErrorBar message={error} onClose={() => setError('')} />{notice && <p className="modal-hint" role="status">{notice}</p>}
    <p className="modal-hint">租户管理员申领后可管理整个租户。租户 ID：{code || '—'}</p>
    {rows.length > 0 && <div className="table-wrap"><table><thead><tr><th>工号 / 学号</th><th>状态</th><th>操作</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.personnelNumber}</td><td>{row.status === 'active' ? '已申领' : row.status === 'pending' ? '待申领' : '已撤销'}</td><td>{row.status !== 'revoked' && <button type="button" className="text-action danger-action" disabled={busy || disabled} onClick={() => void revoke(row)}>撤销</button>}</td></tr>)}</tbody></table></div>}
    <form onSubmit={e => void create(e)}><label>管理员工号 / 学号<input required maxLength={40} value={number} onChange={e => setNumber(e.target.value)} /></label><label>申领初始密码<input required type="password" autoComplete="new-password" maxLength={72} value={password} onChange={e => setPassword(e.target.value)} /></label><div className="modal-actions"><button className="button primary" disabled={busy || disabled}>指定租户管理员</button></div></form></>;
}
