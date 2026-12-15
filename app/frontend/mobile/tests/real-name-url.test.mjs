import assert from 'node:assert/strict';
import { isRealNameReturnUrl, secureRealNameUrl } from '../src/features/profile/realNameUrl.ts';

const configured = 'https://example.com/verify/complete?source=app';
assert.equal(isRealNameReturnUrl('https://example.com/verify/complete?source=app&status=done', configured), true);
assert.equal(isRealNameReturnUrl('https://example.com.attacker.test/verify/complete?source=app', configured), false);
assert.equal(isRealNameReturnUrl('https://example.com/verify/complete-extra?source=app', configured), false);
assert.equal(isRealNameReturnUrl('http://example.com/verify/complete?source=app', configured), false);
assert.equal(isRealNameReturnUrl('https://example.com/verify/complete?source=other', configured), false);
assert.equal(isRealNameReturnUrl('https://example.com:444/verify/complete?source=app', configured), false);
assert.equal(secureRealNameUrl('https://user:pass@example.com'), null);
assert.equal(secureRealNameUrl('intent://example.com'), null);
assert.equal(secureRealNameUrl('not a url'), null);
assert.equal(secureRealNameUrl('https://example.com\\@attacker.test'), null);
assert.equal(secureRealNameUrl('https://example.com:invalid/path'), null);
const nativeUrl = globalThis.URL;
try {
  globalThis.URL = class { protocol = 'https:'; hostname = 'example.com'; username = ''; password = ''; };
  assert.equal(secureRealNameUrl('https://example.com:99999/path'), null);
} finally { globalThis.URL = nativeUrl; }
assert.equal(isRealNameReturnUrl('https://example.com?status=done', 'https://example.com'), true);
assert.equal(isRealNameReturnUrl('https://example.com/verify?source=a=b', 'https://example.com/verify?source=a=b'), true);
assert.equal(isRealNameReturnUrl('https://example.com/verify?source=a=c', 'https://example.com/verify?source=a=b'), false);
assert.equal(isRealNameReturnUrl('https://example.com/verify?source=%ZZ', 'https://example.com/verify?source=a'), false);
try {
  globalThis.URL = class {
    constructor(value) {
      const parsed = new nativeUrl(value);
      Object.assign(this, { protocol: parsed.protocol, hostname: parsed.hostname, port: parsed.port,
        pathname: parsed.pathname, search: parsed.search, username: '', password: '',
        searchParams: { getAll: () => ['a'] } });
    }
  };
  assert.equal(isRealNameReturnUrl('https://example.com/verify?source=a=c', 'https://example.com/verify?source=a=b'), false);
} finally { globalThis.URL = nativeUrl; }
