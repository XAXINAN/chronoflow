import assert from 'node:assert/strict';
import { PASSWORD_MIN_LENGTH, validateNewPassword } from '../src/features/security/passwordService.ts';

assert.equal(PASSWORD_MIN_LENGTH, 12);
assert.match(validateNewPassword('', 'a'.repeat(12), 'a'.repeat(12)), /验证码/);
assert.match(validateNewPassword('123456', 'short', 'short'), /12/);
assert.match(validateNewPassword('123456', 'a'.repeat(12), 'b'.repeat(12)), /不一致/);
assert.equal(validateNewPassword('123456', 'a'.repeat(12), 'a'.repeat(12)), null);
console.log('password policy tests passed');
