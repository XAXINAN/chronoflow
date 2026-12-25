// feature API 服务测试：分页参数、响应校验和列表包装接入真实请求层。
import assert from 'node:assert/strict';
import { listAccounts } from '../src/features/accounts/api.ts';
import { listAdmins } from '../src/features/administrators/api.ts';
import { listAudit } from '../src/features/audit/api.ts';
import { setTokenProvider } from '../src/shared/services/api.ts';

const originalFetch = globalThis.fetch;
const requests = [];
try {
  setTokenProvider(() => '');
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    requests.push({ url: href, method: init.method });
    if (href.includes('/platform/accounts')) return new Response(JSON.stringify({ total: 1, items: [{ id: 1 }] }), { status: 200 });
    if (href.includes('/platform/admins')) return new Response(JSON.stringify({ total: 1, items: [{ id: 2 }] }), { status: 200 });
    if (href.includes('/platform/audit')) return new Response(JSON.stringify({ total: 0, items: [] }), { status: 200 });
    throw new Error(`unexpected URL: ${href}`);
  };

  const accounts = await listAccounts({ page: 2, size: 50, query: ' 阿里 ', status: 'all' });
  assert.deepEqual(accounts, { total: 1, items: [{ id: 1 }] });
  assert.equal(requests.at(-1).url, '/api/platform/accounts?page=2&size=50&q=%E9%98%BF%E9%87%8C&status=all');

  const admins = await listAdmins({ page: 1, size: 50 });
  assert.deepEqual(admins, { total: 1, items: [{ id: 2 }] });
  assert.equal(requests.at(-1).url, '/api/platform/admins?page=1&size=50');

  const audit = await listAudit({ page: 1, size: 100, action: '', target_type: '', target_id: '' });
  assert.deepEqual(audit, { total: 0, items: [] });
  assert.equal(requests.at(-1).url, '/api/platform/audit?page=1&size=100');

  const auditFiltered = await listAudit({ page: 1, size: 100, action: 'admin.create', target_type: 'admin', target_id: '7' });
  assert.equal(requests.at(-1).url, '/api/platform/audit?page=1&size=100&action=admin.create&target_type=admin&target_id=7');

  // 响应契约不符时由 readPage 拒绝，而不是把错误形态交给页面。
  globalThis.fetch = async () => new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
  await assert.rejects(listAccounts({ page: 1, size: 50, query: '', status: 'all' }), /列表响应格式异常/);
  globalThis.fetch = async () => new Response(JSON.stringify([{ id: 2 }]), { status: 200 });
  await assert.rejects(listAdmins({ page: 1, size: 50 }), /列表响应格式异常/);
} finally {
  setTokenProvider(() => '');
  globalThis.fetch = originalFetch;
}

console.log('platform api tests passed');
