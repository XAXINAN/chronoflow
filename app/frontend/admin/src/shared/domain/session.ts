/**
 * 认证状态契约：区分「会话/认证已失效」与「普通权限不足」。
 *
 * 背景：Java 过滤器在管理员被停用、所属租户被停用时返回 403；此前管理端只把 401
 * 当作退出信号，已进入工作台的用户会停留在无法操作的状态。但普通 403（例如没有某
 * 个组织的权限、非平台管理员执行平台操作）不应清除会话。
 *
 * 识别顺序（稳定契约，后端可渐进升级）：
 * 1. 响应体 `code` 字段：`session_invalid` / `unauthenticated` / `account_disabled`
 *    / `tenant_disabled`。这是推荐的机器可读契约，避免依赖提示文案。
 * 2. 兼容 Java 过滤器当前返回的固定 `detail` 文案（见下表）。
 * 3. HTTP 401 一律视为会话失效。
 *
 * 本模块为纯函数，Node 测试可直接导入，无需 React 或 DOM。
 */
export type SessionInvalidReason = 'unauthenticated' | 'account_disabled' | 'tenant_disabled';

const REASON_BY_CODE: Readonly<Record<string, SessionInvalidReason>> = {
  session_invalid: 'unauthenticated',
  unauthenticated: 'unauthenticated',
  invalid_token: 'unauthenticated',
  account_disabled: 'account_disabled',
  admin_disabled: 'account_disabled',
  tenant_disabled: 'tenant_disabled',
};

/**
 * 后端当前固定文案（`UserAuthFilter` / `AdminAuthFilter` / `TenantAccessService`）。
 * 只在状态码为 403 时匹配；普通权限不足的文案不在此表，因此不会触发退出。
 */
const REASON_BY_DETAIL: Readonly<Record<string, SessionInvalidReason>> = {
  '管理员账号已停用': 'account_disabled',
  'Account disabled': 'account_disabled',
  '账号已被停用': 'account_disabled',
  '所属租户已停用，请联系平台管理员': 'tenant_disabled',
  '租户已停用': 'tenant_disabled',
  '租户管理员未绑定有效租户': 'tenant_disabled',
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
    case 'tenant_disabled':
      return '所属租户已停用，请联系平台管理员';
    default:
      return '登录已失效，请重新登录';
  }
}
