import { useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
export function PersonalPassword({token}:{token:string}) {
  const [code,setCode]=useState(''); const [password,setPassword]=useState(''); const [again,setAgain]=useState('');
  const [error,setError]=useState(''); const [notice,setNotice]=useState(''); const [busy,setBusy]=useState(false);
  async function request() {setBusy(true);setError('');try{await api.post('/me/password/request-code',undefined,token);setNotice('验证码已发送至个人账号手机号。');}catch(err){setError(err instanceof Error ? err.message : '发送失败');}finally{setBusy(false);}}
  async function save(e:React.FormEvent){e.preventDefault();if(password!==again){setError('两次密码不一致');return;}setBusy(true);setError('');try{await api.put('/me/password',{code:code.trim(),password},token);setCode('');setPassword('');setAgain('');setNotice('个人账号密码已更新。');}catch(err){setError(err instanceof Error ? err.message : '设置失败');}finally{setBusy(false);}}
  return <section className="panel"><div className="panel-head"><h2>个人账号密码</h2></div><p className="modal-hint">通过当前手机号验证后设置或重置密码；密码至少 12 个字符。</p><ErrorBar message={error} onClose={() => setError('')} />{notice && <p role="status">{notice}</p>}<form onSubmit={e => void save(e)}><button type="button" className="button ghost" disabled={busy} onClick={() => void request()}>获取验证码</button><label>短信验证码<input required value={code} onChange={e => setCode(e.target.value)} /></label><label>新密码<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label><label>再次输入密码<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={again} onChange={e => setAgain(e.target.value)} /></label><button className="button primary" disabled={busy}>保存密码</button></form></section>;
}
