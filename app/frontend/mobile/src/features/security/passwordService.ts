import { api } from '../../shared/services/api';

export const PASSWORD_MIN_LENGTH = 12;

export function validateNewPassword(code: string, password: string, again: string): string | null {
  if (!code.trim()) return '请输入验证码';
  if (password.length < PASSWORD_MIN_LENGTH) return `密码至少需要 ${PASSWORD_MIN_LENGTH} 个字符`;
  if (password !== again) return '两次输入的密码不一致';
  return null;
}

export async function requestPasswordCode(token: string): Promise<void> {
  await api('/me/password/request-code', token, { method: 'POST' });
}

export async function changePassword(token: string, code: string, password: string): Promise<void> {
  await api('/me/password', token, { method: 'PUT', body: JSON.stringify({ code, password }) });
}
