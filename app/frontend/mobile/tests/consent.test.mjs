// 隐私政策版本的待同步同意（第 62 项）。
//
// 覆盖：旧版本升级后重新同意 → 需要提交；网络失败 → 保留待提交记录并可重试；
// 多设备/旧客户端 → 不允许用旧版本覆盖服务端已更新的版本。
import assert from 'node:assert/strict';
import {
  PENDING_CONSENT_KEY,
  consentPayload,
  parsePendingConsent,
  retryPendingConsent,
  shouldSubmitConsent,
  syncConsentNow,
} from '../src/shared/domain/consent.ts';

assert.equal(PENDING_CONSENT_KEY, 'chronoflow-pending-consent-v1');

// 旧版本（2.5）升级到新版本（2.6）并重新同意：本地记录的新版本需要提交。
const pending = { version: '2.6', requestedAt: '2026-12-10T10:00:00.000Z' };
assert.equal(shouldSubmitConsent(pending, '2.6'), true);
// 再次启动时如果仍是同一版本，重试仍然成立（幂等提交）。
assert.equal(shouldSubmitConsent(pending, '2.6'), true);

// 没有待提交记录：不需要提交（登录接口已经带上版本）。
assert.equal(shouldSubmitConsent(null, '2.6'), false);
// 待提交版本比当前应用版本旧（例如应用回滚）：不能提交，避免把服务端降级。
assert.equal(shouldSubmitConsent({ version: '2.5', requestedAt: '' }, '2.6'), false);
// 当前版本为空：不提交。
assert.equal(shouldSubmitConsent(pending, ''), false);

// 本地待提交记录的解析：脏数据按"没有待提交"处理。
assert.deepEqual(parsePendingConsent(JSON.stringify(pending)), pending);
assert.equal(parsePendingConsent(null), null);
assert.equal(parsePendingConsent(''), null);
assert.equal(parsePendingConsent('not json'), null);
assert.equal(parsePendingConsent('null'), null);
assert.equal(parsePendingConsent('{"version":""}'), null);
assert.equal(parsePendingConsent('{"version":123}'), null);
// 缺少 requestedAt 时仍可解析（只影响记录，不影响判断）。
assert.deepEqual(parsePendingConsent('{"version":"2.6"}'), { version: '2.6', requestedAt: '' });

// 提交载荷与服务端契约一致。
assert.deepEqual(consentPayload('2.6', '2026-12-10T10:00:00.000Z'), {
  legal_policy_version: '2.6',
  age_confirmed: true,
  accepted_at: '2026-12-10T10:00:00.000Z',
});

// 多设备时间线：设备 A（旧版本 2.5）不应覆盖服务端 2.6；
// 设备 B（新版本 2.6）提交后再次同步仍是 2.6。
const serverVersion = '2.6';
assert.equal(shouldSubmitConsent({ version: '2.5', requestedAt: '' }, serverVersion) === false, true);
assert.equal(shouldSubmitConsent({ version: '2.6', requestedAt: '' }, serverVersion), true);

// 同意提交失败入队 / 重试：提交失败 → 入队待提交版本；成功 → 清队。
let enqueued = 0;
let cleared = 0;
assert.equal(await syncConsentNow({
  submit: async () => { throw new Error('network'); },
  enqueue: async () => { enqueued += 1; },
  clear: async () => { cleared += 1; },
}), false);
assert.equal(enqueued, 1);
assert.equal(cleared, 0);

assert.equal(await syncConsentNow({
  submit: async () => {},
  enqueue: async () => { enqueued += 1; },
  clear: async () => { cleared += 1; },
}), true);
assert.equal(enqueued, 1);
assert.equal(cleared, 1);

// 入队失败也不抛错（本地同意已生效，服务端同步是后台补偿）。
assert.equal(await syncConsentNow({
  submit: async () => { throw new Error('network'); },
  enqueue: async () => { throw new Error('storage'); },
  clear: async () => {},
}), false);

// 重试：有待提交记录且版本一致 → 提交；失败返回 false；成功清队。
let submitCalls = 0;
let clearCalls = 0;
assert.equal(await retryPendingConsent({ version: '2.6', requestedAt: '' }, '2.6', {
  submit: async () => { submitCalls += 1; throw new Error('network'); },
  clear: async () => { clearCalls += 1; },
}), false);
assert.equal(submitCalls, 1);
assert.equal(clearCalls, 0);

assert.equal(await retryPendingConsent({ version: '2.6', requestedAt: '' }, '2.6', {
  submit: async () => { submitCalls += 1; },
  clear: async () => { clearCalls += 1; },
}), true);
assert.equal(submitCalls, 2);
assert.equal(clearCalls, 1);

// 无待提交记录 / 版本过旧 → 不提交，直接视为成功。
assert.equal(await retryPendingConsent(null, '2.6', { submit: async () => { throw new Error('不应提交'); }, clear: async () => {} }), true);
assert.equal(await retryPendingConsent({ version: '2.5', requestedAt: '' }, '2.6', { submit: async () => { throw new Error('不应提交'); }, clear: async () => {} }), true);

console.log('consent tests passed');
