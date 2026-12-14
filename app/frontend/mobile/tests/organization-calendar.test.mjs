import assert from 'node:assert/strict';
import { calendarOrganizations, organizationCalendarEvents, visibleOrganizationContent } from '../src/features/organizations/organizationCalendar.ts';
const items = [
  { id: 1, tenantId: 12, organizationName: '甲', kind: 'event', title: '会议', notes: null, scheduledAt: '2026-12-10T09:00:00Z', completed: false },
  { id: 2, tenantId: 12, organizationName: '甲', kind: 'todo', title: '待办', notes: null, scheduledAt: null, completed: false },
  { id: 3, tenantId: 13, organizationName: '乙', kind: 'event', title: '通知', notes: null, scheduledAt: 'bad-date', completed: false },
];
assert.deepEqual(new Set(calendarOrganizations(items, [{ tenantId: 14, organizationName: '丙' }]).map(org => org.id)), new Set([12, 13, 14]));
const visible = organizationCalendarEvents(items, new Set());
assert.equal(visible.length, 1);
assert.equal(visible[0].id, -1);
assert.equal(visible[0].organization_name, '甲');
assert.equal(organizationCalendarEvents(items, new Set([12])).length, 0);
assert.deepEqual(visibleOrganizationContent(items, new Set([12])).map(item => item.id), [3]);
console.log('organization calendar tests passed');
