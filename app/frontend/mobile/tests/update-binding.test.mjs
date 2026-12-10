// 更新包与版本元数据的绑定（第 51 项）。
//
// 场景：下载完成后服务端发布了新版本 → 再次检查更新时旧安装包不能被当成新版本安装；
// 暂停 / 续传期间元数据不变 → 仍然可以继续；应用重启后从原生状态恢复 → 匹配才能安装。
import assert from 'node:assert/strict';
import { boundDownloadStatus, canInstall, matchesUpdateInfo } from '../src/features/updates/updateBinding.ts';

const infoA = {
  platform: 'android',
  version: '1.2.0',
  version_code: 10200,
  download_url: 'https://chronocloud.top/downloads/app-1.2.0.apk',
  sha256: 'a'.repeat(64),
  size_bytes: 20_000_000,
  notes: '',
};

const infoB = {
  ...infoA,
  version: '1.3.0',
  version_code: 10300,
  download_url: 'https://chronocloud.top/downloads/app-1.3.0.apk',
  sha256: 'b'.repeat(64),
  size_bytes: 21_000_000,
};

const completeA = {
  state: 'complete',
  downloaded: infoA.size_bytes,
  total: infoA.size_bytes,
  url: infoA.download_url,
  hash: infoA.sha256,
  error: '',
};

// 版本一致：可安装，展示状态原样保留。
assert.equal(matchesUpdateInfo(completeA, infoA), true);
assert.equal(canInstall(completeA, infoA), true);
assert.deepEqual(boundDownloadStatus(completeA, infoA), completeA);

// 版本更替：同一份下载状态不能再匹配新版本，展示回退为 idle 且禁止安装。
assert.equal(matchesUpdateInfo(completeA, infoB), false);
assert.equal(canInstall(completeA, infoB), false);
assert.equal(boundDownloadStatus(completeA, infoB).state, 'idle');

// 只有哈希相同、URL/大小不同的安装包也不能混用。
assert.equal(matchesUpdateInfo({ ...completeA, url: infoB.download_url }, infoA), false);
assert.equal(matchesUpdateInfo({ ...completeA, total: infoB.size_bytes }, infoA), false);
assert.equal(matchesUpdateInfo({ ...completeA, hash: infoB.sha256 }, infoA), false);

// 未下载完成的状态永远不能安装。
for (const state of ['idle', 'downloading', 'paused', 'failed']) {
  assert.equal(canInstall({ ...completeA, state }, infoA), false, `${state} 不应显示可安装`);
}
// 下载中 / 暂停状态只要元数据一致就保留进度展示。
const pausedA = { ...completeA, state: 'paused', downloaded: 10_000_000 };
assert.deepEqual(boundDownloadStatus(pausedA, infoA), pausedA);
const downloadingA = { ...completeA, state: 'downloading', downloaded: 5_000_000 };
assert.deepEqual(boundDownloadStatus(downloadingA, infoA), downloadingA);

// 应用重启：原生状态从 SharedPreferences 恢复（同样字段），匹配则仍可安装。
const restored = { ...completeA };
assert.equal(canInstall(restored, infoA), true);

// 没有版本信息时不做绑定（初始状态原样返回），但也不能安装。
const idle = { state: 'idle', downloaded: 0, total: 0, url: '', hash: '', error: '' };
assert.deepEqual(boundDownloadStatus(idle, null), idle);
assert.equal(canInstall(completeA, null), false);

console.log('update binding tests passed');
