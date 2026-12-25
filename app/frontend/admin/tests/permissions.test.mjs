// 角色/权限模型测试：导航、分区和操作入口都从同一张能力表推导。
import assert from 'node:assert/strict';
import {
  canAccessPlatform,
  canAccessSection,
  capabilitiesFor,
  hasCapability,
  requiresTypedConfirmationFor,
} from '../src/shared/domain/permissions.ts';

assert.deepEqual(capabilitiesFor('super_admin'), ['platform.accounts', 'platform.admins', 'platform.audit', 'platform.announcements', 'platform.app_versions']);
assert.deepEqual(capabilitiesFor('platform_admin'), ['platform.announcements', 'platform.app_versions']);
assert.equal(canAccessPlatform('super_admin'), true);
assert.equal(canAccessPlatform('platform_admin'), true);
assert.equal(canAccessPlatform('unknown-role'), false);

assert.equal(canAccessSection('super_admin', 'accounts'), true);
assert.equal(canAccessSection('super_admin', 'admins'), true);
assert.equal(canAccessSection('super_admin', 'audit'), true);
assert.equal(canAccessSection('platform_admin', 'accounts'), false);
assert.equal(canAccessSection('platform_admin', 'admins'), false);
assert.equal(canAccessSection('platform_admin', 'audit'), false);
assert.equal(canAccessSection('platform_admin', 'announcements'), true);
assert.equal(canAccessSection('super_admin', 'app_versions'), true);
assert.equal(canAccessSection('platform_admin', 'app_versions'), true);
assert.equal(canAccessSection('platform_admin', 'accounts'), false);
assert.equal(hasCapability('super_admin', 'platform.audit'), true);
assert.equal(hasCapability('platform_admin', 'platform.audit'), false);
assert.equal(hasCapability('platform_admin', 'platform.announcements'), true);
assert.equal(hasCapability('platform_admin', 'platform.app_versions'), true);

// 高危动作二次确认集中在能力/动作表：停用超级管理员需要手输账号名，其他角色/动作不需要。
assert.equal(requiresTypedConfirmationFor('platform.admins.disable', 'super_admin'), true);
assert.equal(requiresTypedConfirmationFor('platform.admins.disable', 'platform_admin'), false);

console.log('permissions tests passed');
