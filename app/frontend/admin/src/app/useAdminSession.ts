import { useEffect, useRef, useState } from 'react';
import { AdminApiError, api, setTokenProvider, setUnauthorizedHandler } from '../shared/services/api';
import type { AdminMe, LoginResult } from '../shared/models/api';

const TOKEN_KEY = 'chronoflow-admin-token';
const KIND_KEY = 'chronoflow-admin-kind';
type Kind = 'platform' | 'department';

export function useAdminSession() {
  const [token, setToken] = useState(sessionStorage.getItem(TOKEN_KEY) || '');
  const [kind, setKind] = useState<Kind>(sessionStorage.getItem(KIND_KEY) === 'department' ? 'department' : 'platform');
  const [me, setMe] = useState<AdminMe | null>(null);
  const [departmentLogin, setDepartmentLogin] = useState<'sms'|'password'>('sms');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const loginPending = useRef(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => { setTokenProvider(() => sessionStorage.getItem(TOKEN_KEY) || ''); }, []);
  // 中途会话失效（401）：清理会话并回到登录页，避免各面板停留在"按钮全部失败"的死状态。
  useEffect(() => {
    setUnauthorizedHandler(rejectedToken => {
      if (sessionStorage.getItem(TOKEN_KEY) !== rejectedToken) return;
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(KIND_KEY);
      setToken('');
      setMe(null);
      setPassword('');
      setLoading(false);
      setError('登录已失效，请重新登录');
    });
    return () => setUnauthorizedHandler(null);
  }, []);
  useEffect(() => {
    if (!token) { setMe(null); return; }
    let active = true;
    setLoading(true);
    const profile = kind === 'department'
      ? Promise.all([api.get<{id:number;phone:string}>('/auth/me', token), api.get<unknown[]>('/department-admin/departments', token)]).then(([user, scopes]) => {
          if (!scopes.length) throw new AdminApiError(403, '该账号没有部门管理权限');
          return { id: user.id, username: user.phone, role: 'department_admin', workspace: 'department' as const, tenant: null };
        })
      : api.get<AdminMe>('/admin/me', token);
    profile.then(result => { if (active && sessionStorage.getItem(TOKEN_KEY) === token) setMe(result); })
      .catch(err => { if (active && sessionStorage.getItem(TOKEN_KEY) === token) { setError(err instanceof Error ? err.message : '加载账号信息失败'); if (err instanceof AdminApiError && (err.status === 401 || err.status === 403)) clearSession(); } })
      .finally(() => { if (active && sessionStorage.getItem(TOKEN_KEY) === token) setLoading(false); });
    return () => { active = false; };
  }, [token, kind, profileAttempt]);

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(KIND_KEY);
    setToken(''); setMe(null); setPassword(''); setLoading(false);
  }
  async function logout() {
    const previousToken = token;
    const endpoint = kind === 'department' ? '/auth/logout' : '/admin/logout';
    clearSession();
    if (!previousToken) return;
    try {
      await api.post(endpoint, undefined, previousToken);
    } catch {
      if (!sessionStorage.getItem(TOKEN_KEY)) setError('本地已退出；服务端会话可能在令牌到期前仍有效。');
    }
  }
  async function requestCode() {
    if (!username.trim()) { setError('请输入个人账号手机号'); return; }
    setLoading(true); setError('');
    try { await api.post('/auth/department-admin/request-code', { phone: username.trim() }, ''); }
    catch (err) { setError(err instanceof Error ? err.message : '验证码发送失败'); }
    finally { setLoading(false); }
  }
  async function login() {
    if (loginPending.current) return;
    if (!username.trim() || !password) { setError(kind === 'department' ? '请输入手机号和凭证' : '请输入管理员账号和密码'); return; }
    loginPending.current = true;
    setLoading(true); setError('');
    try {
      const result = kind === 'department'
        ? await api.post<{access_token:string}>(departmentLogin === 'sms' ? '/auth/department-admin/verify' : '/auth/department-admin/password', departmentLogin === 'sms' ? { phone: username.trim(), code: password } : { phone: username.trim(), password }, '')
        : await api.post<LoginResult>('/admin/login', { username: username.trim(), password }, '');
      sessionStorage.setItem(TOKEN_KEY, result.access_token); sessionStorage.setItem(KIND_KEY, kind);
      setTokenProvider(() => sessionStorage.getItem(TOKEN_KEY) || '');
      setPassword(''); setToken(result.access_token);
    } catch (err) { setError(err instanceof Error ? err.message : '登录失败'); }
    finally { loginPending.current = false; setLoading(false); }
  }
  function retryProfile() { setError(''); setProfileAttempt(value => value + 1); }
  function selectKind(value: Kind) { setKind(value); setPassword(''); setError(''); }
  return { token, me, kind, selectKind, departmentLogin, setDepartmentLogin, username, setUsername, password, setPassword, showPassword, setShowPassword, loading, error, logout, login, requestCode, retryProfile };
}
