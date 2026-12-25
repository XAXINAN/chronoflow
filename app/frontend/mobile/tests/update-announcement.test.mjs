import assert from 'node:assert/strict';
import { updateAnnouncementPresentation } from '../src/features/updates/updateAnnouncement.ts';

const info = {
  platform: 'android', version: '1.2.0', version_code: 10200,
  download_url: 'https://chronocloud.top/downloads/app-1.2.0.apk', sha256: 'a'.repeat(64),
  size_bytes: 20 * 1024 * 1024, notes: '',
};
const plannedBytes = 12 * 1024 * 1024;
const status = (state, extra = {}) => ({
  state, downloaded: 0, total: info.size_bytes, transferTotal: plannedBytes,
  url: info.download_url, hash: info.sha256, error: '', ...extra,
});

assert.deepEqual(updateAnnouncementPresentation(info, status('idle'), plannedBytes), {
  primaryAction: 'start', primaryLabel: '下载更新', secondaryLabel: '稍后',
  progressText: '预计下载 12.0 MB（差量更新）', percent: 0, showProgress: false, error: '',
});
assert.deepEqual(updateAnnouncementPresentation(info, status('downloading', { downloaded: 6 * 1024 * 1024 }), plannedBytes), {
  primaryAction: 'pause', primaryLabel: '暂停下载', secondaryLabel: '后台下载',
  progressText: '6.0 MB / 12.0 MB（50%）', percent: 50, showProgress: true, error: '',
});
assert.deepEqual(updateAnnouncementPresentation(info, status('paused', { downloaded: 6 * 1024 * 1024 }), plannedBytes), {
  primaryAction: 'start', primaryLabel: '继续下载', secondaryLabel: '稍后',
  progressText: '6.0 MB / 12.0 MB（50%）', percent: 50, showProgress: true, error: '',
});
assert.deepEqual(updateAnnouncementPresentation(info, status('failed', { downloaded: 6 * 1024 * 1024, error: '网络中断' }), plannedBytes), {
  primaryAction: 'start', primaryLabel: '重新下载', secondaryLabel: '稍后',
  progressText: '6.0 MB / 12.0 MB（50%）', percent: 50, showProgress: false, error: '网络中断',
});
assert.deepEqual(updateAnnouncementPresentation(info, status('complete', { downloaded: info.size_bytes, total: info.size_bytes, transferTotal: undefined }), plannedBytes), {
  primaryAction: 'install', primaryLabel: '立即安装', secondaryLabel: '稍后',
  progressText: '更新已准备好', percent: 100, showProgress: true, error: '',
});
const huge = { ...info, size_bytes: 200 * 1024 * 1024 };
assert.equal(updateAnnouncementPresentation(huge, status('idle'), 0).progressText, '预计下载 200 MB');

console.log('update announcement presentation tests passed');
