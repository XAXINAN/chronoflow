import assert from 'node:assert/strict';
import {
  PASSWORD_CODE_COOLDOWN_SECONDS, PASSWORD_MIN_LENGTH, validateCurrentPassword,
  validateNewPassword, validatePassword, validateVerificationCode,
} from '../src/features/security/passwordService.ts';

const strong = 'Abcdef1!';
assert.equal(PASSWORD_MIN_LENGTH, 8);
assert.equal(strong.length, 8);
assert.equal(PASSWORD_CODE_COOLDOWN_SECONDS, 60);
assert.match(validateNewPassword('', strong, strong), /验证码/);
assert.match(validateNewPassword('123456', 'Aa1!aaa', 'Aa1!aaa'), /8/);
assert.match(validateNewPassword('123456', strong, 'Abcdef2!'), /不一致/);
assert.equal(validateNewPassword('123456', strong, strong), null);

assert.match(validateVerificationCode('  '), /验证码/);
assert.equal(validateVerificationCode(' 123456 '), null);
assert.equal(validatePassword(strong, strong), null);
assert.match(validatePassword('Aa1!aaa', 'Aa1!aaa'), /8/);
assert.match(validatePassword('abcdef1!', 'abcdef1!'), /大写字母/);
assert.match(validatePassword('ABCDEF1!', 'ABCDEF1!'), /小写字母/);
assert.match(validatePassword('Abcdefg!', 'Abcdefg!'), /数字/);
assert.match(validatePassword('Abcdef12', 'Abcdef12'), /符号/);
assert.match(validatePassword(' '.repeat(8), ' '.repeat(8)), /大写字母.*小写字母.*数字.*符号/);
assert.match(validatePassword(strong, 'Abcdef2!'), /不一致/);
assert.match(validatePassword('Abcdef12', 'Abcdef12'), /符号/);
assert.match(validateCurrentPassword(''), /当前密码/);
assert.equal(validateCurrentPassword('old-password-123'), null);
console.log('password policy tests passed');
