import { CircleUserRound, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { PlatformWorkspace } from './PlatformWorkspace';
import { useAdminSession } from '../features/auth/useAdminSession';
import { canAccessPlatform } from '../shared/domain/permissions';

export default function App() {
  const { token, me, username, setUsername, password, setPassword, showPassword, setShowPassword, loading, error, logout, login, retryProfile } = useAdminSession();
  if (!token || !me) return <main className="login-page"><div className="login-card">
    <img className="brand-mark" src={`${import.meta.env.BASE_URL}chronoflow-icon.png`} alt="时纪流" />
    <h1>时纪流·管理后台</h1>
    {token ? <div><p className="error">{error || '正在加载账号信息…'}</p><button type="button" className="button primary wide" disabled={loading} onClick={retryProfile}>重试</button><button type="button" className="button ghost wide" onClick={() => void logout()}>退出登录</button></div> :
      <form onSubmit={e => { e.preventDefault(); void login(); }}>
        <label htmlFor="admin-name">管理员账号</label><div className="password-wrap"><CircleUserRound size={17} /><input id="admin-name" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" autoFocus /></div>
        <label htmlFor="admin-password" style={{ marginTop: 16 }}>密码</label><div className="password-wrap"><KeyRound size={17} /><input id="admin-password" value={password} onChange={e => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} autoComplete="current-password" /><button type="button" className="password-toggle" aria-label={showPassword ? '隐藏密码' : '显示密码'} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        {error && <p className="error">{error}</p>}<button className="button primary wide" disabled={loading}>{loading ? '验证中…' : '进入工作台'}</button>
      </form>}
  </div></main>;
  if (me.workspace === 'platform' && canAccessPlatform(me.role)) return <PlatformWorkspace me={me} onLogout={() => void logout()} />;
  return <main className="login-page"><div className="login-card"><ShieldAlert size={34} /><h1>无权访问</h1><button type="button" className="button ghost wide" onClick={() => void logout()}>退出登录</button></div></main>;
}
