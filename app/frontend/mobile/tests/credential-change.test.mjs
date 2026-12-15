// 凭证变更后的会话结束（第 59 项配套）。
//
// 服务端在换手机号 / 设置或修改个人密码成功后撤销该用户全部令牌（含当前设备）。
// 移动端必须在成功回调内主动结束本地会话，而不是等某个请求 401 再兜底退出。
import assert from 'node:assert/strict';
import {
  credentialChangeNotice,
  requiresReauthentication,
  shouldEndSession,
} from '../src/shared/domain/credentials.ts';

// 两类凭证变更成功后都必须结束本地会话。
assert.equal(shouldEndSession({ event: 'phone-change', succeeded: true }), true);
assert.equal(shouldEndSession({ event: 'password-change', succeeded: true }), true);

// 操作失败（校验失败 / 网络错误）时不能退出，否则用户丢失输入且无法重试。
assert.equal(shouldEndSession({ event: 'phone-change', succeeded: false }), false);
assert.equal(shouldEndSession({ event: 'password-change', succeeded: false }), false);

// 两类事件都需要重新认证，且没有"成功后继续留在页面"的例外。
assert.equal(requiresReauthentication('phone-change'), true);
assert.equal(requiresReauthentication('password-change'), true);

// 提示必须明确告知需要重新登录，并说明原因（账号安全）。
for (const event of ['phone-change', 'password-change']) {
  const notice = credentialChangeNotice(event);
  assert.ok(notice.title.length > 0);
  assert.match(notice.message, /重新登录/);
  assert.match(notice.message, /账号安全/);
  assert.equal(shouldEndSession({ event, succeeded: true }), true);
}
assert.match(credentialChangeNotice('phone-change').message, /新手机号/);

// 决策表：成功 → 退出；失败 → 保留会话。避免以后新增事件时忘记处理。
const events = ['phone-change', 'password-change'];
for (const event of events) {
  for (const succeeded of [true, false]) {
    assert.equal(
      shouldEndSession({ event, succeeded }),
      succeeded,
      `${event} succeeded=${succeeded} 的决策错误`,
    );
  }
}

console.log('credential change tests passed');
