export const ACTION_LABELS: Record<string, string> = {
  'admin.login': '管理员登录',
  'admin.create': '创建管理员',
  'admin.status_change': '管理员状态变更',
  'user.status_change': '个人账号状态变更',
};

export const ACTOR_LABELS: Record<string, string> = {
  platform_admin: '平台管理员',
};

export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
