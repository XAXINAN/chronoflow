/**
 * 部门账号操作权限矩阵 —— UI 与测试的唯一事实来源。
 *
 * 背景：此前每个按钮各自写一串 if，条件互相重叠，导致
 * 非主管理员也能看到「撤销账号」，与页面底部"仅主管理员"的说明矛盾。
 * 现在按钮只渲染本函数返回的动作，权限逻辑单点可测。
 */

export type AccountRole = 'primary' | 'admin' | 'member';
export type AccountStatus = 'active' | 'pending' | 'revoked';
export type AccountAction = 'reset' | 'unbind' | 'revoke';

export type AccountLike = {
  role: string;
  status: string;
};

export type ActionContext = {
  /** 当前部门是否为高危部门（仅主管理员可执行高危操作）。 */
  highRisk: boolean;
  /** 当前登录者是否为该部门的主管理员本人。 */
  isPrimaryHere: boolean;
};

export type RowAction =
  | { kind: 'grant-admin'; label: '设为管理员' }
  | { kind: 'revoke-admin'; label: '撤销管理员' }
  | { kind: 'reset'; label: '重置密码'; action: 'reset' }
  | { kind: 'unbind'; label: '强制解绑'; action: 'unbind' }
  | { kind: 'revoke'; label: '撤销账号'; action: 'revoke' }
  | { kind: 'transfer-primary'; label: '交接主管理员' };

const DESTRUCTIVE = new Set<RowAction['kind']>(['unbind', 'revoke']);

export function isDestructive(kind: RowAction['kind']): boolean {
  return DESTRUCTIVE.has(kind);
}

/**
 * 计算某一行可用的操作。规则：
 * - 已撤销的账号没有任何操作。
 * - 管理员增删（设为/撤销管理员）属高危，仅 highRisk（主管理员）可操作，且不能动 primary。
 * - 重置密码：本人或高危管理员可做，作用于 pending 账号，且不适用于 primary。
 * - 强制解绑：本人或高危管理员可做，作用于 active 账号，且不适用于 primary。
 * - 撤销账号：本人或高危管理员可做，仅作用于 member（不能绕过管理员身份直接撤销同事）。
 * - 交接主管理员：仅当前部门主管理员本人，且目标为 active 的 admin。
 */
export function allowedActions(account: AccountLike, ctx: ActionContext): RowAction[] {
  if (account.status === 'revoked') return [];

  const role = account.role as AccountRole;
  const status = account.status as AccountStatus;
  const actions: RowAction[] = [];
  const canManageOthers = role === 'member' || ctx.highRisk;

  if (ctx.highRisk && role !== 'primary') {
    actions.push(role === 'admin' ? { kind: 'revoke-admin', label: '撤销管理员' } : { kind: 'grant-admin', label: '设为管理员' });
  }
  if (canManageOthers && role !== 'primary') {
    if (status === 'pending') actions.push({ kind: 'reset', label: '重置密码', action: 'reset' });
    if (status === 'active') actions.push({ kind: 'unbind', label: '强制解绑', action: 'unbind' });
    if (status === 'active' && role === 'member') actions.push({ kind: 'revoke', label: '撤销账号', action: 'revoke' });
  }
  if (ctx.isPrimaryHere && role === 'admin' && status === 'active') {
    actions.push({ kind: 'transfer-primary', label: '交接主管理员' });
  }
  return actions;
}
