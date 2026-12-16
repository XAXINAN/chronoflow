import { useState } from 'react';
import { TenantClaim } from '../features/departments/TenantClaim';
import { CircleUserRound, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { PlatformWorkspace } from './PlatformWorkspace';
import { TenantWorkspace } from './TenantWorkspace';
import { DepartmentWorkspace } from './DepartmentWorkspace';
import { useAdminSession } from './useAdminSession';

export default function App() {
  const { token, me, kind, selectKind, departmentLogin, setDepartmentLogin, requestCode, username, setUsername, password, setPassword, showPassword, setShowPassword, loading, error, logout, login, retryProfile, acceptPersonalToken } = useAdminSession();
  const [claiming, setClaiming] = useState(false);

  if (claiming && !token) return <main className="login-page"><div className="login-card"><TenantClaim onComplete={value => { acceptPersonalToken(value); setClaiming(false); }} onBack={() => setClaiming(false)} /></div></main>;

  if (!token || !me) {
    return <main className="login-page"><div className="login-card">
      <img className="brand-mark" src={`${import.meta.env.BASE_URL}chronoflow-icon.png`} alt="时纪流" />
      <h1>时纪流·管理后台</h1>
      <div className="login-tabs" role="group" aria-label="登录方式">
        <button type="button" className={`button ${kind === 'platform' ? 'primary' : 'ghost'}`} disabled={!!token || loading} onClick={() => selectKind('platform')}>平台管理员</button>
        <button type="button" className={`button ${kind === 'department' ? 'primary' : 'ghost'}`} disabled={!!token || loading} onClick={() => selectKind('department')}>租户 / 部门管理员</button>
      </div>
      {kind === 'department' && <div className="login-methods" role="group" aria-label="管理员登录方式"><button type="button" disabled={loading} className={`button ${departmentLogin === 'sms' ? 'primary' : 'ghost'}`} onClick={() => { setDepartmentLogin('sms'); setPassword(''); }}>短信验证码</button><button type="button" disabled={loading} className={`button ${departmentLogin === 'password' ? 'primary' : 'ghost'}`} onClick={() => { setDepartmentLogin('password'); setPassword(''); }}>个人账号密码</button></div>}
      {token && !me ? <div>
        <p className="error">{error || '正在加载账号信息…'}</p>
        <button type="button" className="button primary wide" disabled={loading} onClick={retryProfile}>重试</button>
        <button type="button" className="button ghost wide" onClick={() => void logout()}>退出登录</button>
      </div> : <form onSubmit={e => { e.preventDefault(); void login(); }}>
        <label htmlFor="admin-name">{kind === 'department' ? '个人账号手机号' : '管理员账号'}</label>
        <div className="password-wrap"><CircleUserRound size={17} /><input id="admin-name" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoFocus /></div>
        <label htmlFor="admin-password" style={{ marginTop: 16 }}>{kind === 'department' && departmentLogin === 'sms' ? '短信验证码' : '密码'}</label>
        <div className="password-wrap"><KeyRound size={17} /><input id="admin-password" value={password} onChange={e => setPassword(e.target.value)} type={showPassword ? "text" : "password"} autoComplete="current-password" /><button type="button" className="password-toggle" aria-label={showPassword ? "隐藏密码" : "显示密码"} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        {kind === 'department' && departmentLogin === 'sms' && <button type="button" className="button ghost" disabled={loading} onClick={() => void requestCode()}>获取验证码</button>}
        {error && <p className="error">{error}</p>}
        <button className="button primary wide" disabled={loading}>{loading ? '验证中…' : '进入工作台'}<span>→</span></button>
      </form>}
      {!token && <button type="button" className="claim-entry" onClick={() => setClaiming(true)}>首次使用？申领租户管理员身份 →</button>}
    </div></main>;
  }

  // 明确枚举：未知/缺失的 workspace 一律拒绝，绝不回落到租户后台。
  // 此前用 `return <TenantWorkspace/>` 兜底，任何拼写错误或服务端新增角色都会
  // 被当成租户管理员渲染，属于越权展示的风险点。
  switch (me.workspace) {
    case 'department':
      return <DepartmentWorkspace token={token} me={me} onLogout={() => void logout()} />;
    case 'platform':
      return <PlatformWorkspace token={token} me={me} onLogout={() => void logout()} />;
    case 'tenant':
      return <TenantWorkspace token={token} me={me} onLogout={() => void logout()} />;
    default:
      return <main className="login-page"><div className="login-card">
        <ShieldAlert size={34} aria-hidden="true" />
        <h1>无权访问</h1>
        <p className="muted">当前账号（{me.username}）没有可用的工作台权限。如需开通，请联系平台管理员。</p>
        <button type="button" className="button ghost wide" onClick={() => void logout()}>退出登录</button>
      </div></main>;
  }
}
