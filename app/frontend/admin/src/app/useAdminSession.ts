import { useEffect, useRef, useState } from 'react';
import { AdminApiError, api, setSessionInvalidHandler, setTokenProvider } from '../shared/services/api';
import { sessionInvalidMessage } from '../shared/domain/session';
import type { AdminMe, LoginResult } from '../shared/models/api';

const TOKEN_KEY = 'chronoflow-admin-token';

export function useAdminSession() {
  const [token, setToken] = useState(sessionStorage.getItem(TOKEN_KEY) || '');
  const [me, setMe] = useState<AdminMe | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const loginPending = useRef(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [error, setError] = useState('');

  // 会话令牌只有一个来源：API 层每次请求都从 sessionStorage 读取最新值；
  // 各 feature 不再接收 token prop。
  useEffect(() => { setTokenProvider(() => sessionStorage.getItem(TOKEN_KEY) || ''); }, []);
  // 会话失效（401，或账号停用导致的 403）：统一清理会话并回到登录页。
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
    const profile = api.get<AdminMe>('/admin/me', token);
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
  }, [token, profileAttempt]);

  function clearSession() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(''); setMe(null); setPassword(''); setLoading(false);
  }
  async function logout() {
    const previousToken = token;
    const endpoint = '/admin/logout';
    clearSession();
    if (!previousToken) return;
    try {
      await api.post(endpoint, undefined, previousToken);
    } catch {
      if (!sessionStorage.getItem(TOKEN_KEY)) setError('本地已退出；服务端会话可能在令牌到期前仍有效。');
    }
  }
  async function login() {
    if (loginPending.current) return;
    if (!username.trim() || !password) { setError('请输入管理员账号和密码'); return; }
    loginPending.current = true;
    setLoading(true); setError('');
    try {
      const result = await api.post<LoginResult>('/admin/login', { username: username.trim(), password }, '');
      sessionStorage.setItem(TOKEN_KEY, result.access_token);
      setPassword(''); setToken(result.access_token);
    } catch (err) { setError(err instanceof Error ? err.message : '登录失败'); }
    finally { loginPending.current = false; setLoading(false); }
  }
  function retryProfile() { setError(''); setProfileAttempt(value => value + 1); }
  return { token, me, username, setUsername, password, setPassword, showPassword, setShowPassword, loading, error, logout, login, retryProfile };
}
