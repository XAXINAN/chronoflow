// 外部链接白名单回归测试。
// 纪灵回复属于不可信内容：链接必须显式确认，且只允许 http/https。
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const { isSafeExternalUrl } = await import(pathToFileURL(path.join(here, '..', 'src', 'features', 'chat', 'safeUrl.ts')).href);

// 放行：仅 http/https。
assert.equal(isSafeExternalUrl('https://example.com/a'), true);
assert.equal(isSafeExternalUrl('http://example.com'), true);
assert.equal(isSafeExternalUrl('  https://example.com  '), true);
assert.equal(isSafeExternalUrl('https://example.com:8443/p?q=1#f'), true);

// 拒绝：危险协议与畸形输入 —— 这些是模型输出可能携带的注入向量。
assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
assert.equal(isSafeExternalUrl('JavaScript:alert(1)'), false);
assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
assert.equal(isSafeExternalUrl('intent://scan/#Intent;scheme=zxing;end'), false);
assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
assert.equal(isSafeExternalUrl('market://details?id=com.evil'), false);
assert.equal(isSafeExternalUrl('tel:10086'), false);
assert.equal(isSafeExternalUrl(''), false);
assert.equal(isSafeExternalUrl('   '), false);
assert.equal(isSafeExternalUrl('https://'), false);
assert.equal(isSafeExternalUrl('https://user:pass@example.com/'), false);
assert.equal(isSafeExternalUrl('https://trusted.example\\@evil.example/'), false);
assert.equal(isSafeExternalUrl('https://example.com:99999/'), false);
const nativeUrl = globalThis.URL;
try {
  globalThis.URL = class { protocol = 'https:'; hostname = 'example.com'; username = ''; password = ''; };
  assert.equal(isSafeExternalUrl('https://example.com:99999/'), false);
} finally { globalThis.URL = nativeUrl; }
assert.equal(isSafeExternalUrl(null), false);
assert.equal(isSafeExternalUrl(undefined), false);
assert.equal(isSafeExternalUrl('https://example.com/' + 'a'.repeat(2100)), false);

console.log('chat link safety tests passed');
