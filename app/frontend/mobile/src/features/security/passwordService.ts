import { api } from '../../shared/services/api';

export const PASSWORD_MIN_LENGTH = 8;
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

function hasAsciiSymbol(password: string): boolean {
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i);
    if ((code >= 33 && code <= 47) || (code >= 58 && code <= 64) || (code >= 91 && code <= 96) || (code >= 123 && code <= 126)) return true;
  }
  return false;
}

export function validatePassword(password: string, again: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `密码至少需要 ${PASSWORD_MIN_LENGTH} 个字符`;
  const missing: string[] = [];
  if (!/[A-Z]/.test(password)) missing.push('大写字母');
  if (!/[a-z]/.test(password)) missing.push('小写字母');
  if (!/[0-9]/.test(password)) missing.push('数字');
  if (!hasAsciiSymbol(password)) missing.push('符号（如 !@#$%）');
  if (missing.length) return `密码还需包含${missing.join('、')}`;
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
