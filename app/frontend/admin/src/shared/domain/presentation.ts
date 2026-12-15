export const ACTION_LABELS: Record<string, string> = {
  'admin.login': '管理员登录',
  'admin.create': '创建管理员',
  'admin.status_change': '管理员状态变更',
  'user.status_change': '个人账号状态变更',
  'tenant.create': '开通租户',
  'tenant.status_change': '租户状态变更',
  'org.create': '创建组织',
  'org.rename': '重命名组织',
  'org.move': '移动组织',
  'org.status_change': '组织状态变更',
  'person.create': '添加人员',
  'person.import': '批量导入人员',
  'person.update': '更新人员',
  'membership.add': '加入组织',
  'membership.role_change': '调整组织角色',
  'membership.remove': '移出组织',
  'join.approve': '通过绑定申请',
  'join.reject': '拒绝绑定申请',
};

export const ACTOR_LABELS: Record<string, string> = {
  platform_admin: '平台管理员',
  tenant_admin: '租户管理员',
  person_manager: '组织负责人',
};

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
