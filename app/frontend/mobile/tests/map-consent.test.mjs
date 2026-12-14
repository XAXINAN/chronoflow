// 地图入口的告知与同意（第 58 项）。
//
// 日历地点搜索、日历地图选点、待办地点选点、识别结果选点必须共用同一个决定函数：
// 首次进入 → 说明；同意 → 直接打开；拒绝 → 不打开；再次进入 → 仍然说明；
// 撤回（退出登录/清除同意）后 → 重新说明。
import assert from 'node:assert/strict';
import {
  MAP_CONSENT_KEY,
  MAP_CONSENT_VALUE,
  decideMapEntry,
  parseMapConsent,
} from '../src/features/maps/mapConsent.ts';

const entries = ['calendar-search', 'calendar-picker', 'todo-picker', 'recognition-picker'];

assert.equal(MAP_CONSENT_KEY, 'chronoflow-amap-consent-v2');
assert.equal(MAP_CONSENT_VALUE, '1');

// 未同意：每个入口都先弹说明，不直接打开。
for (const entry of entries) {
  assert.deepEqual(decideMapEntry(false, entry), { action: 'prompt', entry });
}
// 同意后：所有入口都直接打开（统一入口，不存在绕过同意流程的路径）。
for (const entry of entries) {
  assert.deepEqual(decideMapEntry(true, entry), { action: 'open', entry });
}

// 首次进入（本地没有记录）→ 说明。
assert.equal(parseMapConsent(null), false);
// 同意后写入 '1' → 后续进入直接打开。
assert.equal(parseMapConsent('1'), true);
// 脏数据、旧版字符串、撤回后的空值都按未同意处理。
for (const raw of ['', 'true', '0', ' {"accepted":true}', '1 ']) {
  assert.equal(parseMapConsent(raw), false, `不应把 ${JSON.stringify(raw)} 当作同意`);
}

// 拒绝 = 不写入本地：再次进入仍然说明。
assert.equal(parseMapConsent(null), false);
assert.deepEqual(decideMapEntry(parseMapConsent(null), 'todo-picker'), { action: 'prompt', entry: 'todo-picker' });

// 撤回 = 清空本地值：再次进入仍然说明。
assert.equal(parseMapConsent(null), false);
assert.deepEqual(decideMapEntry(parseMapConsent(null), 'calendar-search'), { action: 'prompt', entry: 'calendar-search' });

console.log('map consent tests passed');
