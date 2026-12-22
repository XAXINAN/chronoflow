import assert from 'node:assert/strict';
import { plannedTransferBytes, selectDelta } from '../src/features/updates/deltaPolicy.ts';

const patch = { from_version_code: 4, base_sha256: 'a'.repeat(64), sha256: 'b'.repeat(64), size_bytes: 100, download_url: 'https://chronocloud.top/downloads/4-5.cfdelta' };
assert.deepEqual(selectDelta([patch], 4, 500), patch);
assert.equal(selectDelta([patch], 3, 500), null);
assert.equal(selectDelta([patch], 4, 100), null);
assert.equal(selectDelta([{ ...patch, base_sha256: 'invalid' }], 4, 500), null);
assert.equal(selectDelta([{ ...patch, download_url: 'https://elsewhere.example/downloads/a.cfdelta' }], 4, 500), null);
assert.equal(selectDelta([{ ...patch, size_bytes: Infinity }], 4, 500), null);
assert.equal(selectDelta(undefined, 4, 500), null);
assert.equal(plannedTransferBytes([patch], 4, 500), 100);
assert.equal(plannedTransferBytes([patch], 3, 500), 500);
assert.equal(plannedTransferBytes(undefined, 4, 500), 500);
