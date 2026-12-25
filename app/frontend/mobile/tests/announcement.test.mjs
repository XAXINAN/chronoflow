import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { getAnnouncements } = await import('../src/features/announcements/announcementService.ts');

const originalFetch = globalThis.fetch;
try {
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    return { ok: true, json: async () => [{ id: 1, level: 'critical', title: '重要公告', body: '请重新下载', dismissible: false }] };
  };
  const list = await getAnnouncements(9);
  assert.equal(list[0].title, '重要公告');
  assert.equal(list[0].kind, 'notice', '旧响应缺少 kind 时应归一化为普通公告');
  assert.equal(String(request.url).includes('/app/announcements?platform=android&version_code=9'), true);
  assert.equal(request.init.headers.has('Authorization'), false, '公告查询不应依赖登录令牌');
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => [{ id: 2, kind: 'software_update', level: 'warning', title: '新版本', body: '请更新', dismissible: true, update: { version: '0.0.11', version_code: 12 } }],
  });
  const typed = await getAnnouncements(10);
  assert.equal(typed[0].kind, 'software_update');
  assert.equal(typed[0].update.version_code, 12);
} finally {
  globalThis.fetch = originalFetch;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dialog = readFileSync(path.join(root, 'src/features/announcements/AppAnnouncementHost.tsx'), 'utf8');
assert.match(dialog, /AnnouncementModal/, '统一根弹窗必须能展示普通公告');
assert.match(dialog, /useAnnouncements/, '统一根弹窗必须查询免登录公告');
assert.equal(existsSync(path.join(root, 'src/features/updates/AppUpdateDialog.tsx')), false, '独立更新弹窗已删除');
assert.equal(existsSync(path.join(root, 'src/features/updates/SoftwareUpdate.tsx')), false, '独立软件更新弹窗已删除');
console.log('announcement tests passed');
