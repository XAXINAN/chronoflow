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
assert.equal(isRealNameReturnUrl('https://example.com?status=done', 'https://example.com'), true);
