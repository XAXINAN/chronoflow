// 公告表单转换为请求体：软件更新公告不携带外链动作，普通公告保留外链字段。
import assert from 'node:assert/strict';
import { buildAnnouncementPayload } from '../src/features/announcements/payload.ts';

const base = {
  title: '  新版本  ', body: '  修复更新提示  ', level: 'warning', dismissible: true,
  min_version_code: '3', max_version_code: '10',
};
const update = buildAnnouncementPayload({
  ...base, kind: 'software_update', action_label: '下载', action_url: 'https://chronocloud.top/product.html',
});
assert.deepEqual(update, {
  kind: 'software_update', title: '新版本', body: '修复更新提示', level: 'warning', dismissible: true,
  action_label: '', action_url: '', min_version_code: 3, max_version_code: 10,
});
const notice = buildAnnouncementPayload({
  ...base, kind: 'notice', min_version_code: '', max_version_code: '', action_label: '查看', action_url: 'https://chronocloud.top/product.html',
});
assert.equal(notice.kind, 'notice');
assert.equal(notice.action_label, '查看');
assert.equal(notice.action_url, 'https://chronocloud.top/product.html');
assert.equal(notice.min_version_code, null);
assert.equal(notice.max_version_code, null);

console.log('announcement payload tests passed');
