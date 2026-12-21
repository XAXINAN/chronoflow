// 共享校验与错误文案测试。
import assert from 'node:assert/strict';
import { errorMessage } from '../src/shared/domain/errors.ts';
import { MIN_REASON_LENGTH, validateActionReason } from '../src/shared/domain/validation.ts';

assert.equal(MIN_REASON_LENGTH, 2);
const message = '请填写原因（至少 2 个字符）';
assert.equal(validateActionReason(undefined), message);
assert.equal(validateActionReason(''), message);
assert.equal(validateActionReason(' a '), message);
assert.equal(validateActionReason('ok'), null);
assert.equal(validateActionReason(' ok '), null);

assert.equal(errorMessage(new Error('加载失败'), '兜底'), '加载失败');
assert.equal(errorMessage(new Error('   '), '兜底'), '兜底');
assert.equal(errorMessage('not-an-error', '兜底'), '兜底');

console.log('validation tests passed');
