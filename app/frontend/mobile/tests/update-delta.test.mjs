import assert from 'node:assert/strict';
import { plannedTransferBytes, selectDelta } from '../src/features/updates/deltaPolicy.ts';

const patch = { from_version_code: 4, base_sha256: 'a'.repeat(64), sha256: 'b'.repeat(64), size_bytes: 100, download_url: 'https://chronocloud.top/downloads/4-5.cfdelta' };
const base = 'a'.repeat(64);
const otherBase = 'c'.repeat(64);

// 版本一致且本机 APK 摘要与 base_sha256 一致：命中差量。
assert.deepEqual(selectDelta([patch], 4, 500, base), patch);
// 版本不一致：不命中。
assert.equal(selectDelta([patch], 3, 500, base), null);
// 差量不小于完整包：不命中。
assert.equal(selectDelta([patch], 4, 100, base), null);
// base_sha256 不合法：不命中。
assert.equal(selectDelta([{ ...patch, base_sha256: 'invalid' }], 4, 500, base), null);
// download_url 域名不符：不命中。
assert.equal(selectDelta([{ ...patch, download_url: 'https://elsewhere.example/downloads/a.cfdelta' }], 4, 500, base), null);
// size_bytes 非法：不命中。
assert.equal(selectDelta([{ ...patch, size_bytes: Infinity }], 4, 500, base), null);
// 非数组：不命中。
assert.equal(selectDelta(undefined, 4, 500, base), null);

// base-mismatch-fallback-to-full 契约：本机 APK 摘要与 base_sha256 不一致 → 差量不可用，回退完整包。
assert.equal(selectDelta([patch], 4, 500, otherBase), null);
// 读不到本机摘要：同样回退完整包（不能高估差量）。
assert.equal(selectDelta([patch], 4, 500, null), null);

// 预计传输量：命中差量返回差量大小，否则返回完整包大小。
assert.equal(plannedTransferBytes([patch], 4, 500, base), 100);
assert.equal(plannedTransferBytes([patch], 3, 500, base), 500);
assert.equal(plannedTransferBytes([patch], 4, 500, otherBase), 500);
assert.equal(plannedTransferBytes(undefined, 4, 500, base), 500);
