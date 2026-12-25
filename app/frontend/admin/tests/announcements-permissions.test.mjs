import assert from 'node:assert/strict';
import { canAccessSection, hasCapability } from '../src/shared/domain/permissions.ts';

assert.equal(hasCapability('super_admin', 'platform.announcements'), true);
assert.equal(canAccessSection('super_admin', 'announcements'), true);
assert.equal(hasCapability('platform_admin', 'platform.announcements'), false);
assert.equal(canAccessSection('platform_admin', 'announcements'), false);
console.log('announcement admin permissions tests passed');
