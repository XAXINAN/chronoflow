import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import { api } from '../../shared/services/api';
import { saveSessionToken } from '../../shared/services/sessionStorage';

type Options = {
  setToken: (token: string | null) => void; setLoadError: Dispatch<SetStateAction<boolean>>;
  policyAccepted: boolean; ageConfirmed: boolean;
  setConsentDeclined: Dispatch<SetStateAction<boolean>>; load: (token: string) => Promise<void>;
  legalPolicyVersion: string;
  sessionGeneration: { current: number };
};

export function useLoginController({ setToken, setLoadError, policyAccepted, ageConfirmed, setConsentDeclined, load, legalPolicyVersion, sessionGeneration }: Options) {
  const Alert = useAppDialog();
  const [phone, setPhone] = useState(''); const [code, setCode] = useState('');
  const [password, setPassword] = useState(''); const [loginMode, setLoginMode] = useState<'code' | 'password'>('code');
  const [busy, setBusy] = useState(false); const [codeSending, setCodeSending] = useState(false); const [codeCooldown, setCodeCooldown] = useState(0); const [codeMessage, setCodeMessage] = useState(''); const [error, setError] = useState('');
  const signingIn = useRef(false);
  useEffect(() => { if (codeCooldown <= 0) return; const timer = setTimeout(() => setCodeCooldown(value => value - 1), 1000); return () => clearTimeout(timer); }, [codeCooldown]);

  async function requestCode() {
    if (!policyAccepted) { setConsentDeclined(false); return; }
    if (!phone.trim()) { setError('请先输入手机号'); return; }
    if (codeCooldown > 0 || codeSending) return;
    setCodeSending(true); setError(''); setCodeMessage('');
    try {
      const result = await api<{ development_code?: string; message: string }>('/auth/request-code', undefined, { method: 'POST', body: JSON.stringify({ phone: phone.trim() }) });
      setCodeMessage(result.development_code ? '验证码已准备好' : '验证码已发送，请查收短信'); setCodeCooldown(60);
    } catch (e) { setError(e instanceof Error ? e.message : '验证码发送失败'); }
    finally { setCodeSending(false); }
  }
  async function signIn() {
    if (signingIn.current) return;
    if (!policyAccepted) { setConsentDeclined(false); return; }
    if (!ageConfirmed) { Alert.alert('请先阅读并同意', '请先阅读并勾选同意《用户协议》《隐私政策》和《儿童隐私保护规则》，并确认年龄及监护人同意说明，再登录。'); return; }
    if (!phone.trim()) { setError('请输入手机号'); return; }
    if (loginMode === 'password' && !password) { setError('请输入密码'); return; }
    if (loginMode === 'code' && !code.trim()) { setError('请输入验证码'); return; }
    signingIn.current = true;
    const generation = sessionGeneration.current;
    setBusy(true); setError('');
    let loggedIn = false;
    try {
      const path = loginMode === 'password' ? '/auth/password' : '/auth/verify';
      const body = { phone: phone.trim(), ...(loginMode === 'password' ? { password } : { code: code.trim() }), age_confirmed: ageConfirmed, legal_policy_version: legalPolicyVersion };
      const result = await api<{ access_token: string }>(path, undefined, { method: 'POST', body: JSON.stringify(body) });
      setPassword('');
      if (generation !== sessionGeneration.current) return;
      await saveSessionToken(result.access_token);
      if (generation !== sessionGeneration.current) return;
      loggedIn = true;
      setToken(result.access_token); await load(result.access_token);
    }
    catch (e) {
      if (generation !== sessionGeneration.current) return;
      if (loggedIn) setLoadError(true);
      else setError(e instanceof Error ? e.message : '登录失败');
    } finally { signingIn.current = false; setBusy(false); }
  }
  return { phone, setPhone, code, setCode, password, setPassword, loginMode, setLoginMode, busy, setBusy, codeSending, setCodeSending, codeCooldown, setCodeCooldown, codeMessage, setCodeMessage, error, setError, requestCode, signIn };
}
