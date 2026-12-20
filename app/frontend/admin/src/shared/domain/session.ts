/** 区分会话失效与普通权限不足。 */
export type SessionInvalidReason = 'unauthenticated' | 'account_disabled';

const REASON_BY_CODE: Readonly<Record<string, SessionInvalidReason>> = {
  session_invalid: 'unauthenticated',
  unauthenticated: 'unauthenticated',
  invalid_token: 'unauthenticated',
  account_disabled: 'account_disabled',
  admin_disabled: 'account_disabled',
};

/**
 * 只在状态码为 403 时匹配；普通权限不足的文案不在此表，因此不会触发退出。
 */
const REASON_BY_DETAIL: Readonly<Record<string, SessionInvalidReason>> = {
  '管理员账号已停用': 'account_disabled',
  'Account disabled': 'account_disabled',
  '账号已被停用': 'account_disabled',
};

export function classifySessionFailure(input: { status: number; code?: string | null; detail?: string | null }): SessionInvalidReason | null {
  const code = input.code?.trim().toLowerCase();
  if (code) {
    const byCode = REASON_BY_CODE[code];
    if (byCode) return byCode;
  }
  if (input.status === 401) return 'unauthenticated';
  if (input.status !== 403) return null;
  const detail = input.detail?.trim();
  return detail ? REASON_BY_DETAIL[detail] ?? null : null;
}

/** 会话失效时展示给用户的说明（不丢弃服务端已给出的普通错误文案）。 */
export function sessionInvalidMessage(reason: SessionInvalidReason): string {
  switch (reason) {
    case 'account_disabled':
      return '账号已被停用，请联系平台管理员';
    default:
      return '登录已失效，请重新登录';
  }
}
