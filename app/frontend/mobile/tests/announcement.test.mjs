import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.equal(String(request.url).includes('/app/announcements?platform=android&version_code=9'), true);
  assert.equal(request.init.headers.has('Authorization'), false, '公告查询不应依赖登录令牌');
} finally {
  globalThis.fetch = originalFetch;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dialog = readFileSync(path.join(root, 'src/features/updates/AppUpdateDialog.tsx'), 'utf8');
assert.match(dialog, /AnnouncementModal/, '统一根弹窗必须能展示普通公告');
assert.match(dialog, /useAnnouncements/, '统一根弹窗必须查询免登录公告');
console.log('announcement tests passed');
