// 角色/权限模型测试：导航、分区和操作入口都从同一张能力表推导。
import assert from 'node:assert/strict';
import {
  canAccessPlatform,
  canAccessSection,
  capabilitiesFor,
  hasCapability,
} from '../src/shared/domain/permissions.ts';

assert.deepEqual(capabilitiesFor('super_admin'), ['platform.accounts', 'platform.admins', 'platform.audit']);
assert.deepEqual(capabilitiesFor('platform_admin'), []);
assert.equal(canAccessPlatform('super_admin'), true);
assert.equal(canAccessPlatform('platform_admin'), false);
assert.equal(canAccessPlatform('unknown-role'), false);

assert.equal(canAccessSection('super_admin', 'accounts'), true);
assert.equal(canAccessSection('super_admin', 'admins'), true);
assert.equal(canAccessSection('super_admin', 'audit'), true);
assert.equal(canAccessSection('platform_admin', 'accounts'), false);
assert.equal(canAccessSection('platform_admin', 'admins'), false);
assert.equal(canAccessSection('platform_admin', 'audit'), false);
assert.equal(hasCapability('super_admin', 'platform.audit'), true);
assert.equal(hasCapability('platform_admin', 'platform.audit'), false);

console.log('permissions tests passed');
