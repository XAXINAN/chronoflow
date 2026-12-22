import assert from 'node:assert/strict';
import {
  PASSWORD_CODE_COOLDOWN_SECONDS, PASSWORD_MIN_LENGTH, validateCurrentPassword,
  validateNewPassword, validatePassword, validateVerificationCode,
} from '../src/features/security/passwordService.ts';

assert.equal(PASSWORD_MIN_LENGTH, 8);
assert.equal(PASSWORD_CODE_COOLDOWN_SECONDS, 60);
assert.match(validateNewPassword('', 'a'.repeat(8), 'a'.repeat(8)), /验证码/);
assert.match(validateNewPassword('123456', 'short', 'short'), /8/);
assert.match(validateNewPassword('123456', 'a'.repeat(8), 'b'.repeat(8)), /不一致/);
assert.equal(validateNewPassword('123456', 'a'.repeat(8), 'a'.repeat(8)), null);

assert.match(validateVerificationCode('  '), /验证码/);
assert.equal(validateVerificationCode(' 123456 '), null);
assert.match(validatePassword('short', 'short'), /8/);
assert.match(validatePassword('a'.repeat(7), 'a'.repeat(7)), /8/);
assert.equal(validatePassword('a'.repeat(8), 'a'.repeat(8)), null);
assert.match(validatePassword('a'.repeat(8), 'b'.repeat(8)), /不一致/);
assert.match(validateCurrentPassword(''), /当前密码/);
assert.equal(validateCurrentPassword('old-password-123'), null);
console.log('password policy tests passed');
