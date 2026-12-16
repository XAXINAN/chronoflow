import { useEffect, useRef, useState } from 'react';
import { AdminApiError, api, setSessionInvalidHandler, setTokenProvider } from '../shared/services/api';
import { sessionInvalidMessage } from '../shared/domain/session';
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
  // 会话失效（401，或账号/租户停用导致的 403）：统一清理会话并回到登录页。
  // 普通权限不足的 403 不清会话，由各页面展示错误，避免误退出。
  useEffect(() => {
    setSessionInvalidHandler(({ token: rejectedToken, reason }) => {
      if (sessionStorage.getItem(TOKEN_KEY) !== rejectedToken) return;
      clearSession();
      setError(sessionInvalidMessage(reason));
    });
    return () => setSessionInvalidHandler(null);
  }, []);
  useEffect(() => {
    if (!token) { setMe(null); return; }
    let active = true;
    setLoading(true);
    const profile = kind === 'department'
      // 同时确认部门列表可访问（403/401 会在请求层按会话契约处理）；返回空列表也允许进入，
      // 因为组织注销后部门管理员会失去全部部门范围，但仍需阅读站内通知。
      ? Promise.all([api.get<{id:number;phone:string}>('/auth/me', token), api.get<unknown[]>('/department-admin/departments', token)]).then(([user]) => {
          return { id: user.id, username: user.phone, role: 'department_admin', workspace: 'department' as const, tenant: null };
        })
      : api.get<AdminMe>('/admin/me', token);
    profile.then(result => { if (active && sessionStorage.getItem(TOKEN_KEY) === token) setMe(result); })
      .catch(err => {
        if (!active || sessionStorage.getItem(TOKEN_KEY) !== token) return;
        if (err instanceof AdminApiError && err.isSessionInvalid) {
          clearSession();
          setError(sessionInvalidMessage(err.sessionReason ?? 'unauthenticated'));
          return;
        }
        setError(err instanceof Error ? err.message : '加载账号信息失败');
      })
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
  function acceptPersonalToken(value: string) {
    sessionStorage.setItem(TOKEN_KEY, value); sessionStorage.setItem(KIND_KEY, 'department');
    setTokenProvider(() => sessionStorage.getItem(TOKEN_KEY) || ''); setKind('department'); setError(''); setToken(value);
  }
  function retryProfile() { setError(''); setProfileAttempt(value => value + 1); }
  function selectKind(value: Kind) { setKind(value); setPassword(''); setError(''); }
  return { token, me, kind, selectKind, departmentLogin, setDepartmentLogin, username, setUsername, password, setPassword, showPassword, setShowPassword, loading, error, logout, login, requestCode, retryProfile, acceptPersonalToken };
}
