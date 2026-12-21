// 管理员领域规则测试：自操作、高危二次确认与创建表单校验。
import assert from 'node:assert/strict';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_USERNAME_MIN_LENGTH,
  canChangeAdminStatus,
  requiresTypedConfirmation,
  validateNewAdmin,
} from '../src/features/administrators/adminRules.ts';

const me = { id: 1, username: 'root', role: 'super_admin', workspace: 'platform' };
const self = { id: 1, username: 'root', role: 'super_admin', disabled: false };
const otherSuper = { id: 2, username: 'other', role: 'super_admin', disabled: false };
const otherPlatform = { id: 3, username: 'ops', role: 'platform_admin', disabled: false };

assert.equal(ADMIN_USERNAME_MIN_LENGTH, 3);
assert.equal(ADMIN_PASSWORD_MIN_LENGTH, 12);
assert.equal(canChangeAdminStatus(me, self), false);
assert.equal(canChangeAdminStatus(me, otherSuper), true);
assert.equal(requiresTypedConfirmation(otherSuper, true), true);
assert.equal(requiresTypedConfirmation(otherPlatform, true), false);
assert.equal(requiresTypedConfirmation(otherSuper, false), false);

const message = '账号至少 3 个字符，密码至少 12 位';
assert.equal(validateNewAdmin('ab', '123456789012'), message);
assert.equal(validateNewAdmin('abc', '12345678901'), message);
assert.equal(validateNewAdmin('abc', '123456789012'), null);
assert.equal(validateNewAdmin('  abc  ', '123456789012'), null);

console.log('admin rules tests passed');
