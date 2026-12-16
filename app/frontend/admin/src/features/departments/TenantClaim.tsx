import { useState } from 'react';
import { api } from '../../shared/services/api';
export function TenantClaim({ onComplete, onBack }: { onComplete: (token: string) => void; onBack: () => void }) {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [accepted, setAccepted] = useState(false);
  const [token, setToken] = useState(''); const [tenant, setTenant] = useState(''); const [number, setNumber] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  async function requestCode() { setBusy(true); setError(''); try { await api.post('/auth/request-code', { phone: phone.trim() }, ''); setNotice('验证码已发送'); } catch (err) { setError(err instanceof Error ? err.message : '发送失败'); } finally { setBusy(false); } }
  async function verify(e: React.FormEvent) { e.preventDefault(); if (!accepted) { setError('请先确认年龄并同意相关规则'); return; } setBusy(true); setError(''); try {
    const result = await api.post<{access_token:string}>('/auth/verify', { phone: phone.trim(), code: code.trim(), age_confirmed: true, legal_policy_version: '1.0' }, ''); setToken(result.access_token); setCode(''); setNotice('个人账号验证成功');
  } catch (err) { setError(err instanceof Error ? err.message : '验证失败'); } finally { setBusy(false); } }
  async function claim(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); try { await api.post('/me/tenant-administrators/claim', { tenant_code: tenant.trim(), personnel_number: number.trim(), password }, token); setPassword(''); onComplete(token); } catch (err) { setError(err instanceof Error ? err.message : '申领失败'); } finally { setBusy(false); } }
  return <div className="tenant-claim">
    <div className="claim-heading"><p className="eyebrow">管理员身份申领</p><h2>{token ? '填写申领信息' : '验证个人账号'}</h2><p>{token ? '请输入平台管理员提供的租户信息。' : '先使用个人账号手机号验证，再申领租户管理员身份。'}</p></div>
    <div className="claim-steps" aria-label="申领进度"><span className={!token ? 'active' : 'done'}><b>1</b> 验证账号</span><i aria-hidden="true" /><span className={token ? 'active' : ''}><b>2</b> 申领身份</span></div>
    {error && <p className="claim-error" role="alert">{error}</p>}{notice && <p className="claim-notice" role="status">{notice}</p>}
    {!token ? <form className="claim-form" onSubmit={e => void verify(e)}>
      <label>个人账号手机号<div className="password-wrap"><input required inputMode="tel" placeholder="请输入手机号" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></div></label>
      <label>短信验证码<div className="claim-code-row"><div className="password-wrap"><input required inputMode="numeric" placeholder="输入验证码" value={code} onChange={e => setCode(e.target.value)} autoComplete="one-time-code" /></div><button type="button" className="button ghost" disabled={busy || !phone.trim()} onClick={() => void requestCode()}>获取验证码</button></div></label>
      <label className="claim-consent"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /><span>我已阅读并同意<a href="/terms.html" target="_blank" rel="noreferrer">用户协议</a>、<a href="/privacy.html" target="_blank" rel="noreferrer">隐私政策</a>和<a href="/children.html" target="_blank" rel="noreferrer">儿童隐私保护规则</a>；本人已满 12 周岁，未满 14 周岁已取得监护人同意。</span></label>
      <button className="button primary wide" disabled={busy}>{busy ? '验证中…' : '验证个人账号'}</button>
    </form> : <form className="claim-form" onSubmit={e => void claim(e)}>
      <label>租户 ID<div className="password-wrap"><input required placeholder="输入租户 ID" value={tenant} onChange={e => setTenant(e.target.value)} /></div></label>
      <label>工号 / 学号<div className="password-wrap"><input required placeholder="输入工号或学号" value={number} maxLength={40} onChange={e => setNumber(e.target.value)} /></div></label>
      <label>申领初始密码<div className="password-wrap"><input required type="password" placeholder="输入初始密码" value={password} maxLength={72} onChange={e => setPassword(e.target.value)} /></div></label>
      <button className="button primary wide" disabled={busy}>{busy ? '申领中…' : '申领并进入工作台'}</button>
    </form>}
    <button type="button" className="claim-back" disabled={busy} onClick={() => { if (token) void api.post('/auth/logout', undefined, token).catch(() => {}); onBack(); }}>← 返回登录</button>
  </div>;
}
