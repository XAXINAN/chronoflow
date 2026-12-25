// 管理端创建软件更新公告时，类型必须进入实际请求体。
import assert from 'node:assert/strict';
import { createAnnouncement } from '../src/features/announcements/api.ts';
import { setTokenProvider } from '../src/shared/services/api.ts';

const originalFetch = globalThis.fetch;
let request;
try {
  setTokenProvider(() => 'admin-token');
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify({ id: 7 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const result = await createAnnouncement({
    kind: 'software_update',
    title: '时纪流 0.0.10 已发布',
    body: '建议更新到最新版本。',
    level: 'warning',
    dismissible: true,
    action_label: '',
    action_url: '',
    min_version_code: 3,
    max_version_code: 10,
  });
  assert.deepEqual(result, { id: 7 });
  assert.equal(request.url, '/api/admin/announcements');
  assert.equal(request.init.method, 'POST');
  const body = JSON.parse(request.init.body);
  assert.equal(body.kind, 'software_update');
  assert.equal(body.max_version_code, 10);
  assert.equal(body.action_url, '');
} finally {
  setTokenProvider(() => '');
  globalThis.fetch = originalFetch;
}

console.log('announcement create api tests passed');
