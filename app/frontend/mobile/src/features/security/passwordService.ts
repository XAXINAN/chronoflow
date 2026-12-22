import { api } from '../../shared/services/api';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_CODE_COOLDOWN_SECONDS = 60;

export type PasswordVerification = {
  ticket: string;
  expires_at: string;
  has_password: boolean;
};

export function validateVerificationCode(code: string): string | null {
  if (!code.trim()) return '请输入手机验证码';
  return null;
}

export function validatePassword(password: string, again: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `密码至少需要 ${PASSWORD_MIN_LENGTH} 个字符`;
  if (password !== again) return '两次输入的密码不一致';
  return null;
}

export function validateCurrentPassword(oldPassword: string): string | null {
  if (!oldPassword) return '请输入当前密码';
  return null;
}

/** 兼容原先合并表单的校验入口；新流程分步调用上面的独立校验。 */
export function validateNewPassword(code: string, password: string, again: string): string | null {
  return validateVerificationCode(code) ?? validatePassword(password, again);
}

export async function requestPasswordCode(token: string): Promise<{ development_code?: string; message?: string }> {
  return api('/me/password/request-code', token, { method: 'POST' });
}

export async function verifyPasswordCode(token: string, code: string): Promise<PasswordVerification> {
  const result = await api<PasswordVerification>('/me/password/verify-code', token, {
    method: 'POST',
    body: JSON.stringify({ code: code.trim() }),
  });
  if (!result || typeof result.ticket !== 'string' || typeof result.has_password !== 'boolean') {
    throw new Error('验证响应无效');
  }
  return result;
}

export async function changePassword(token: string, ticket: string, password: string, oldPassword?: string): Promise<void> {
  const body = oldPassword === undefined ? { ticket, password } : { ticket, password, old_password: oldPassword };
  await api('/me/password', token, { method: 'PUT', body: JSON.stringify(body) });
}
