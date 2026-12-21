// 展示映射集中测试：未知动作/角色/结果保留原值，避免界面出现空标签。
import assert from 'node:assert/strict';
import { actionLabel, actorLabel, resultLabel, roleLabel } from '../src/shared/domain/presentation.ts';

assert.equal(actionLabel('admin.login'), '管理员登录');
assert.equal(actionLabel('new.action'), 'new.action');
assert.equal(actorLabel('platform_admin'), '平台管理员');
assert.equal(actorLabel('system'), 'system');
assert.equal(roleLabel('super_admin'), '超级管理员');
assert.equal(roleLabel('platform_admin'), '平台管理员');
assert.equal(roleLabel('guest'), 'guest');
assert.equal(resultLabel('success'), '成功');
assert.equal(resultLabel('ok'), '成功');
assert.equal(resultLabel('failed'), 'failed');

console.log('presentation tests passed');
