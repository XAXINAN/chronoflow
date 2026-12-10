// 隐私政策版本的待同步同意（第 62 项）。
//
// 覆盖：旧版本升级后重新同意 → 需要提交；网络失败 → 保留待提交记录并可重试；
// 多设备/旧客户端 → 不允许用旧版本覆盖服务端已更新的版本。
import assert from 'node:assert/strict';
import {
  PENDING_CONSENT_KEY,
  consentPayload,
  parsePendingConsent,
  shouldSubmitConsent,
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

console.log('consent tests passed');
