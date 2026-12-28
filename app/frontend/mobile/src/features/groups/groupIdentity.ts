export type ContentSourceIdentity = {
  rail: string;
  text: string;
};

/** 12 色稳定身份色板：同一群组在来源页、日程卡片和待办卡片始终使用同一种颜色。 */
export const GROUP_SOURCE_IDENTITY_COLORS = [
  '#267D68', '#4F6FD8', '#A85E14', '#7755C2', '#C04F6E', '#267A8C',
  '#617432', '#995A37', '#3E6FA3', '#8A5A9C', '#2F7B52', '#A34C3E',
] as const;

export const PERSONAL_SOURCE_IDENTITY: ContentSourceIdentity = Object.freeze({
  rail: '#b8b8b1',
  text: '#777770',
});

export function groupSourceIdentity(groupId?: number | null): ContentSourceIdentity {
  const numeric = groupId != null && Number.isFinite(groupId) ? Math.trunc(Math.abs(groupId)) : 0;
  const index = numeric > 0 ? (numeric - 1) % GROUP_SOURCE_IDENTITY_COLORS.length : 0;
  const color = GROUP_SOURCE_IDENTITY_COLORS[index];
  return { rail: color, text: color };
}

export function contentSourceIdentity(source?: 'personal' | 'group', groupId?: number | null): ContentSourceIdentity {
  return source === 'group' ? groupSourceIdentity(groupId) : PERSONAL_SOURCE_IDENTITY;
}

export function contentSourceLabel(source?: 'personal' | 'group', groupName?: string | null) {
  return source === 'group' ? (groupName || '群组') : '个人';
}
