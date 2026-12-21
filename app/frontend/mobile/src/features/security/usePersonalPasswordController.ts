import { useState } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import { changePassword, requestPasswordCode, validateNewPassword } from './passwordService';

/** 个人密码表单的全部状态与请求，组件只负责渲染。 */
export function usePersonalPasswordController(token: string, onChanged: () => void) {
  const dialog = useAppDialog();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);

  async function request() {
    setBusy(true);
    try {
      await requestPasswordCode(token);
      dialog.alert('验证码已发送', '请输入发送到个人账号手机号的验证码。');
    } catch (error) {
      dialog.alert('发送失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(false); }
  }

  async function save() {
    const problem = validateNewPassword(code, password, again);
    if (problem) {
      dialog.alert('请检查输入', `${problem}。请输入验证码及至少 12 个字符的密码，并确保两次密码一致。`);
      return;
    }
    setBusy(true);
    try {
      await changePassword(token, code.trim(), password);
      setCode(''); setPassword(''); setAgain('');
      onChanged();
    } catch (error) {
      dialog.alert('设置失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(false); }
  }

  return { code, setCode, password, setPassword, again, setAgain, busy, request, save };
}
