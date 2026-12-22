// 实名认证 WebView 的导航 allowlist（第 22 项）。
//
// 旧实现只校验"是 HTTPS + URL 形状合法"，认证页面可以导航到任意 HTTPS 站点。
// 新实现只允许：认证服务商（阿里云）域名、认证起始地址同源页面、配置的回跳地址。
import assert from 'node:assert/strict';
import {
  REAL_NAME_PROVIDER_HOSTS,
  allowedRealNameNavigation,
  isRealNameProviderHost,
} from '../src/features/profile/realNameUrl.ts';

const policy = {
  certifyUrl: 'https://saf.aliyun.com/certify/page?certifyId=abc',
  returnUrl: 'https://chronocloud.top/',
};

assert.deepEqual([...REAL_NAME_PROVIDER_HOSTS], ['aliyun.com', 'alicdn.com', 'aliyuncs.com']);

// 服务商域名（含子域名）放行。
for (const host of ['aliyun.com', 'saf.aliyun.com', 'cloudauth.aliyun.com', 'o.alicdn.com', 'img.alicdn.com', 'bucket.oss-cn-shanghai.aliyuncs.com']) {
  assert.equal(isRealNameProviderHost(host), true, `${host} 应属于认证服务商`);
  assert.equal(allowedRealNameNavigation(`https://${host}/page`, policy), true, `${host} 的跳转应放行`);
  assert.equal(isRealNameProviderHost(host.toUpperCase()), true, '域名大小写不敏感');
}

// 阿里云认证短链实际跳转到蚂蚁集团的指定认证页面。
assert.equal(allowedRealNameNavigation('https://render.antgroup.com/p/verify', policy), true);
assert.equal(allowedRealNameNavigation('https://evil.render.antgroup.com/p/verify', policy), false);
assert.equal(allowedRealNameNavigation('https://render.antgroup.com.evil.test/p/verify', policy), false);

// 形似域名不算：必须按完整标签匹配。
for (const host of ['aliyun.com.evil.test', 'notaliyun.com', 'aliyuncs.com.cn', 'evil-alicdn.com', '']) {
  assert.equal(isRealNameProviderHost(host), false, `${host} 不应被当作服务商域名`);
  if (host) assert.equal(allowedRealNameNavigation(`https://${host}/page`, policy), false);
}

// 任意第三方 HTTPS 站点必须被阻止。
assert.equal(allowedRealNameNavigation('https://example.com/phish', policy), false);
assert.equal(allowedRealNameNavigation('https://attacker.test/saf.aliyun.com', policy), false);
// 非 HTTPS / 带凭据的地址一律阻止。
assert.equal(allowedRealNameNavigation('http://saf.aliyun.com/page', policy), false);
assert.equal(allowedRealNameNavigation('https://user:pass@saf.aliyun.com/page', policy), false);
assert.equal(allowedRealNameNavigation('javascript:alert(1)', policy), false);
assert.equal(allowedRealNameNavigation('intent://scan', policy), false);
// WebView 初始空页允许。
assert.equal(allowedRealNameNavigation('about:blank', policy), true);

// 回跳地址（应用域名）放行，包含服务端追加的查询参数。
assert.equal(allowedRealNameNavigation('https://chronocloud.top/', policy), true);
assert.equal(allowedRealNameNavigation('https://chronocloud.top/?response=%7B%22code%22%3A%221000%22%7D', policy), true);
// 回跳域名的其他路径 / 其他端口不放行（回跳只按配置的 origin+path 精确匹配）。
assert.equal(allowedRealNameNavigation('https://chronocloud.top/other', policy), false);
assert.equal(allowedRealNameNavigation('https://chronocloud.top:444/', policy), false);
// 回跳域名前缀伪造不放行。
assert.equal(allowedRealNameNavigation('https://chronocloud.top.attacker.test/', policy), false);

// 认证起始地址与示例域名不同时，仍允许其同源页面（服务端可配置认证域名）。
const customPolicy = { certifyUrl: 'https://verify.example.cn/certify?x=1', returnUrl: 'https://chronocloud.top/' };
assert.equal(allowedRealNameNavigation('https://verify.example.cn/next?x=2', customPolicy), true);
assert.equal(allowedRealNameNavigation('https://verify.example.cn.evil.test/next', customPolicy), false);
assert.equal(allowedRealNameNavigation('https://other.example.cn/next', customPolicy), false);

// 没有回跳地址时只放行服务商域名（不回退到"任意 HTTPS"）。
assert.equal(allowedRealNameNavigation('https://chronocloud.top/', { certifyUrl: policy.certifyUrl, returnUrl: '' }), false);
assert.equal(allowedRealNameNavigation('https://saf.aliyun.com/x', { certifyUrl: policy.certifyUrl, returnUrl: '' }), true);

console.log('real name navigation allowlist tests passed');
