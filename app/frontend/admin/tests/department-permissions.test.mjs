// 部门账号权限矩阵测试：确保 UI 不会展示越权操作。
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { allowedActions } = await import(pathToFileURL(path.join(here, '..', 'src', 'shared', 'domain', 'departmentPermissions.ts')).href);

const kinds = (account, ctx) => allowedActions(account, ctx).map(action => action.kind);

const primaryCtx = { highRisk: true, isPrimaryHere: true };
const adminCtx = { highRisk: false, isPrimaryHere: false };

// 已撤销账号：任何身份都无可用操作。
for (const role of ['primary', 'admin', 'member']) {
  assert.deepEqual(kinds({ role, status: 'revoked' }, primaryCtx), [], `${role} revoked`);
  assert.deepEqual(kinds({ role, status: 'revoked' }, adminCtx), [], `${role} revoked adminCtx`);
}

// 主管理员不可被降权、解绑、撤销或重置。
for (const status of ['active', 'pending']) {
  assert.deepEqual(kinds({ role: 'primary', status }, primaryCtx), [], `primary ${status} untouched`);
}

// 普通管理员（非高危）：只能管理 member，不能动同行 admin —— 这是此前的越权点。
assert.deepEqual(kinds({ role: 'admin', status: 'active' }, adminCtx), [], 'admin cannot act on peer admin');
assert.ok(kinds({ role: 'member', status: 'active' }, adminCtx).includes('unbind'));
assert.ok(kinds({ role: 'member', status: 'active' }, adminCtx).includes('revoke'));
assert.ok(!kinds({ role: 'member', status: 'active' }, adminCtx).includes('grant-admin'), 'admin cannot grant admin');

// 高危（主管理员）：可增删管理员，但仍不可撤销 peer admin 账号本身。
const onAdmin = kinds({ role: 'admin', status: 'active' }, primaryCtx);
assert.ok(onAdmin.includes('revoke-admin'));
assert.ok(onAdmin.includes('transfer-primary'));
assert.ok(!onAdmin.includes('revoke'), 'must not bypass admin by revoking account');

// 重置密码仅对 pending；解绑仅对 active。
// pending 的 member 也可以先被设为管理员（待申领时提升身份是合法流程）。
assert.deepEqual(kinds({ role: 'member', status: 'pending' }, primaryCtx), ['grant-admin', 'reset']);
// active member 在高危上下文里可被提权、解绑或撤销。
assert.deepEqual(kinds({ role: 'member', status: 'active' }, primaryCtx), ['grant-admin', 'unbind', 'revoke']);
// 非高危管理员对 member 只能解绑/撤销，不能提权。
assert.deepEqual(kinds({ role: 'member', status: 'active' }, adminCtx), ['unbind', 'revoke']);
assert.deepEqual(kinds({ role: 'member', status: 'pending' }, adminCtx), ['reset']);

// 移交仅当"我是主管理员"且目标是 active admin。
assert.ok(!kinds({ role: 'admin', status: 'active' }, { highRisk: true, isPrimaryHere: false }).includes('transfer-primary'));
assert.ok(!kinds({ role: 'admin', status: 'pending' }, primaryCtx).includes('transfer-primary'));

// 关键回归：非高危管理员永远看不到任何管理员增删动作。
for (const status of ['pending', 'active']) {
  const row = kinds({ role: 'member', status }, adminCtx);
  assert.ok(!row.includes('grant-admin') && !row.includes('revoke-admin'), 'admin must never see admin grant/revoke');
}

console.log('department permission matrix tests passed');
