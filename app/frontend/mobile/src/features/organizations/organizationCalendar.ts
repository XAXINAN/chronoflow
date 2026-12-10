import type { EventItem } from '../../shared/models/api';

export type OrganizationContent = { id: number; tenantId: number; organizationName: string; kind: 'event' | 'todo'; title: string; notes: string | null; scheduledAt: string | null; completed: boolean };
export type CalendarOrganization = { id: number; name: string; code?: string };
export type DepartmentIdentity = { tenantId: number; organizationName: string; organizationCode?: string };

export function calendarOrganizations(items: OrganizationContent[], identities: DepartmentIdentity[] = []): CalendarOrganization[] {
  const organizations = new Map<number, CalendarOrganization>();
  for (const identity of identities) if (Number.isSafeInteger(identity.tenantId) && identity.tenantId > 0) organizations.set(identity.tenantId, { id: identity.tenantId, name: identity.organizationName, code: identity.organizationCode });
  for (const item of items) if (item.kind === 'event' && item.scheduledAt && !organizations.has(item.tenantId)) organizations.set(item.tenantId, { id: item.tenantId, name: item.organizationName });
  return Array.from(organizations.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN') || a.id - b.id);
}

export function organizationCalendarEvents(items: OrganizationContent[], hidden: ReadonlySet<number>): EventItem[] {
  return items.filter(item => item.kind === 'event' && item.scheduledAt && Number.isFinite(new Date(item.scheduledAt).getTime()) && !hidden.has(item.tenantId)).map(item => ({
    id: -item.id, user_id: 0, title: item.title, start_at: item.scheduledAt!, notes: item.notes,
    recurrence: null, skipped_dates: [], organization_name: item.organizationName,
  }));
}
export const hiddenOrganizationsKey = (userId: number) => `chronoflow-calendar-hidden-organizations-v1-${userId}`;
