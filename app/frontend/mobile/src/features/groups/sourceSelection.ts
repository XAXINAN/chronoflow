import type { GroupSummary } from '../../shared/models/api';

export type ContentSourceFilter = {
  personal: boolean;
  /** null 表示全部群组；数组表示只选择这些群组。 */
  groupIds: number[] | null;
};

export const ALL_CONTENT_SOURCE_FILTER: ContentSourceFilter = Object.freeze({
  personal: true,
  groupIds: null,
});

type SourceAwareItem = { source?: 'personal' | 'group'; group_id?: number };

export function selectedContentGroupIds(filter: ContentSourceFilter, groups: readonly GroupSummary[]): number[] {
  if (filter.groupIds === null) return groups.map(group => group.id);
  const selected = new Set(filter.groupIds);
  return groups.filter(group => selected.has(group.id)).map(group => group.id);
}

export function isAllContentSourcesSelected(filter: ContentSourceFilter, groups: readonly GroupSummary[]) {
  if (!filter.personal) return false;
  if (filter.groupIds === null) return true;
  return groups.length > 0 && groups.every(group => filter.groupIds?.includes(group.id));
}

export function matchesContentFilter(item: SourceAwareItem, filter: ContentSourceFilter) {
  if (item.source !== 'group') return filter.personal;
  if (item.group_id == null) return false;
  return filter.groupIds === null || filter.groupIds.includes(item.group_id);
}

export function filterMixedContent<T extends SourceAwareItem>(
  items: readonly T[],
  filter: ContentSourceFilter,
): T[] {
  return items.filter(item => matchesContentFilter(item, filter));
}

export function sourceFilterLabel(filter: ContentSourceFilter, groups: readonly GroupSummary[]) {
  if (isAllContentSourcesSelected(filter, groups)) return '全部';
  const selectedIds = selectedContentGroupIds(filter, groups);
  const selectedCount = selectedIds.length;
  if (!filter.personal && selectedCount === 0) return '未选';
  if (filter.personal && selectedCount === 0) return '个人';
  if (!filter.personal && groups.length > 0 && selectedCount === groups.length) return '全部群组';
  if (!filter.personal) {
    if (selectedCount === 1) return groups.find(group => group.id === selectedIds[0])?.name || '群组';
    return `${selectedCount} 个群组`;
  }
  return `个人 + ${selectedCount} 群`;
}

export function sourceFilterSummary(
  filter: ContentSourceFilter,
  groups: readonly GroupSummary[],
  total: number,
  viewLabel?: '日程' | '待办',
) {
  const selectedIds = selectedContentGroupIds(filter, groups);
  const selectedCount = selectedIds.length;
  const countLabel = viewLabel ? `${viewLabel} ${total} 项` : `${total} 项`;
  if (!filter.personal && selectedCount === 0) return '未选择来源';
  if (isAllContentSourcesSelected(filter, groups)) return `全部来源 · ${countLabel}`;
  const parts: string[] = [];
  if (filter.personal) parts.push('个人');
  if (selectedCount > 0) {
    if (selectedCount === groups.length) parts.push('全部群组');
    else if (filter.personal) parts.push(`${selectedCount} 群`);
    else if (selectedCount === 1) parts.push(groups.find(group => group.id === selectedIds[0])?.name || '群组');
    else parts.push(`${selectedCount} 个群组`);
  }
  return `${parts.join(' + ')} · ${countLabel}`;
}

export function normalizeSourceQuery(value: string) {
  return value.trim().toLowerCase();
}

export function visibleSourceGroups(groups: readonly GroupSummary[], query: string) {
  const normalized = normalizeSourceQuery(query);
  if (!normalized) return [...groups];
  return groups.filter(group => group.name.toLowerCase().includes(normalized));
}

export function allVisibleSourcesSelected(filter: ContentSourceFilter, groups: readonly GroupSummary[], query: string) {
  const normalized = normalizeSourceQuery(query);
  if (!normalized) return isAllContentSourcesSelected(filter, groups);
  const visible = visibleSourceGroups(groups, normalized);
  return visible.length > 0 && visible.every(group => filter.groupIds === null || filter.groupIds.includes(group.id));
}

export function togglePersonalSource(filter: ContentSourceFilter): ContentSourceFilter {
  return { ...filter, personal: !filter.personal };
}

export function toggleGroupSource(
  filter: ContentSourceFilter,
  groupId: number,
  groups: readonly GroupSummary[],
): ContentSourceFilter {
  if (!groups.some(group => group.id === groupId)) return filter;
  const selected = new Set(selectedContentGroupIds(filter, groups));
  if (selected.has(groupId)) selected.delete(groupId);
  else selected.add(groupId);
  const next = groups.filter(group => selected.has(group.id)).map(group => group.id);
  return { ...filter, groupIds: next.length === groups.length ? null : next };
}

export function toggleAllVisibleSources(
  filter: ContentSourceFilter,
  groups: readonly GroupSummary[],
  query: string,
): ContentSourceFilter {
  const normalized = normalizeSourceQuery(query);
  const visible = visibleSourceGroups(groups, normalized);
  if (normalized && visible.length === 0) return filter;
  const allSelected = allVisibleSourcesSelected(filter, groups, normalized);
  if (!normalized) {
    return allSelected ? { personal: false, groupIds: [] } : { personal: true, groupIds: null };
  }
  const selected = new Set(selectedContentGroupIds(filter, groups));
  for (const group of visible) {
    if (allSelected) selected.delete(group.id);
    else selected.add(group.id);
  }
  const next = groups.filter(group => selected.has(group.id)).map(group => group.id);
  return { ...filter, groupIds: groups.length > 0 && next.length === groups.length ? null : next };
}

export function pruneContentSourceFilter(
  filter: ContentSourceFilter,
  groups: readonly GroupSummary[],
): ContentSourceFilter {
  if (filter.groupIds === null) return filter;
  const allowed = new Set(groups.map(group => group.id));
  const next = filter.groupIds.filter((id, index, values) => allowed.has(id) && values.indexOf(id) === index);
  const unchanged = next.length === filter.groupIds.length && next.every((id, index) => id === filter.groupIds?.[index]);
  if (unchanged) return filter;
  if (!filter.personal && filter.groupIds.length > 0 && next.length === 0) {
    return { personal: true, groupIds: [] };
  }
  return { ...filter, groupIds: next };
}
