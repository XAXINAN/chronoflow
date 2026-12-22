import { useEffect, useState } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import {
  changePassword, PASSWORD_CODE_COOLDOWN_SECONDS, PASSWORD_MIN_LENGTH, requestPasswordCode,
  validateCurrentPassword, validatePassword, validateVerificationCode, verifyPasswordCode,
} from './passwordService';

export type PasswordStep = 'verify' | 'password';

/** 个人密码表单的全部状态与请求，组件只负责渲染。 */
export function usePersonalPasswordController(token: string, onChanged: () => void) {
  const dialog = useAppDialog();
  const [step, setStep] = useState<PasswordStep>('verify');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [hasPassword, setHasPassword] = useState(false);
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeSending, setCodeSending] = useState(false);
  const [codeCooldown, setCodeCooldown] = useState(0);
  const [codeMessage, setCodeMessage] = useState('');

  useEffect(() => {
    if (codeCooldown <= 0) return;
    const timer = setTimeout(() => setCodeCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [codeCooldown]);

  async function request() {
    if (codeSending || codeCooldown > 0) return;
    setCodeSending(true);
    try {
      const result = await requestPasswordCode(token);
      setCodeMessage(result.development_code ? '验证码已准备好' : '验证码已发送，请查收短信');
      setCodeCooldown(PASSWORD_CODE_COOLDOWN_SECONDS);
    } catch (error) {
      dialog.alert('发送失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setCodeSending(false); }
  }

  async function verify() {
    const problem = validateVerificationCode(code);
    if (problem) {
      dialog.alert('请检查输入', problem);
      return;
    }
    setBusy(true);
    try {
      const result = await verifyPasswordCode(token, code);
      setTicket(result.ticket);
      setHasPassword(result.has_password);
      setStep('password');
      setCode(''); setPassword(''); setAgain(''); setOldPassword('');
    } catch (error) {
      dialog.alert('验证失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(false); }
  }

  async function save() {
    if (!ticket) {
      setStep('verify');
      dialog.alert('请重新验证', '请先完成手机验证码验证。');
      return;
    }
    const passwordProblem = validatePassword(password, again);
    if (passwordProblem) {
      dialog.alert('请检查输入', `${passwordProblem}。密码需至少 ${PASSWORD_MIN_LENGTH} 个字符，并同时包含大写字母、小写字母、数字和符号，且两次输入一致。`);
      return;
    }
    if (hasPassword) {
      const oldPasswordProblem = validateCurrentPassword(oldPassword);
      if (oldPasswordProblem) {
        dialog.alert('请检查输入', oldPasswordProblem);
        return;
      }
    }
    setBusy(true);
    try {
      await changePassword(token, ticket, password, hasPassword ? oldPassword : undefined);
      setCode(''); setPassword(''); setAgain(''); setOldPassword(''); setTicket('');
      onChanged();
    } catch (error) {
      dialog.alert(hasPassword ? '修改失败' : '设置失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(false); }
  }

  function backToVerification() {
    if (busy) return;
    setStep('verify');
    setTicket('');
    setHasPassword(false);
    setPassword(''); setAgain(''); setOldPassword('');
  }

  return {
    step, code, setCode, password, setPassword, again, setAgain, oldPassword, setOldPassword,
    hasPassword, busy, codeSending, codeCooldown, codeMessage, request, verify, save, backToVerification,
  };
}
