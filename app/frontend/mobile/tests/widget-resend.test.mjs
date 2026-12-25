// Android 桌面组件待办补发：只有成功或 404 的条目才从队列移除，失败保留重试。
import assert from 'node:assert/strict';
import { pendingIdsToClear } from '../src/features/widget/widgetResend.ts';

// 部分成功：成功与 404 清除，普通失败保留。
assert.deepEqual(pendingIdsToClear([
  { id: 1, ok: true },
  { id: 2, ok: false },
  { id: 3, ok: false, notFound: true },
  { id: 4, ok: false, notFound: false },
]), [1, 3]);

assert.deepEqual(pendingIdsToClear([]), []);
assert.deepEqual(pendingIdsToClear([{ id: 5, ok: false }]), []);
assert.deepEqual(pendingIdsToClear([{ id: 6, ok: true }, { id: 7, ok: true }]), [6, 7]);

console.log('widget resend tests passed');
