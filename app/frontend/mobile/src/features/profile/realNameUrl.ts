/** Parse only secure web addresses without embedded credentials. */
export function secureRealNameUrl(value: string): URL | null {
  // React Native's URL implementation is intentionally permissive, so reject
  // malformed authorities and backslashes before parsing on either platform.
  const authority = /^https:\/\/[a-z0-9.-]+(?::([0-9]{1,5}))?(?=[/?#]|$)/i.exec(value);
  if (!authority || /[\\\s]/.test(value) || (authority[1] !== undefined && Number(authority[1]) > 65535)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** The provider may append query parameters, but must return to the configured origin and path. */
export function isRealNameReturnUrl(candidate: string, configured: string): boolean {
  const actual = secureRealNameUrl(candidate);
  const expected = secureRealNameUrl(configured);
  if (!actual || !expected || actual.hostname.toLowerCase() !== expected.hostname.toLowerCase() ||
      (actual.port || '443') !== (expected.port || '443') || actual.pathname !== expected.pathname) return false;
  const expectedQuery = parseQuery(expected.search);
  const actualQuery = parseQuery(actual.search);
  if (!expectedQuery || !actualQuery) return false;
  for (const [name, value] of expectedQuery) {
    if (!actualQuery.some(([key, item]) => key === name && item === value)) return false;
  }
  return true;
}

function parseQuery(search: string): [string, string][] | null {
  try {
    return search.replace(/^\?/, '').split('&').filter(Boolean).map(part => {
      const separator = part.indexOf('=');
      const decode = (value: string) => decodeURIComponent(value.replace(/\+/g, ' '));
      return [decode(separator < 0 ? part : part.slice(0, separator)), decode(separator < 0 ? '' : part.slice(separator + 1))];
    });
  } catch { return null; }
}

/**
 * 阿里云实人认证（CloudAuth / 金融级实人认证）认证页面及静态资源域名。
 * 认证短链还可能跳转至蚂蚁集团的 render.antgroup.com，按完整主机名放行。
 *
 * 依据：仓库内 `RealNameDialogs.tsx` 加载的官方 SDK `o.alicdn.com/yd-cloudauth/...`，
 * 以及阿里云文档中实人认证 H5 页面使用的 aliyun 域名族。认证页可能在这些域名之间跳转，
 * 因此按域名后缀放行；任何其他 HTTPS 站点都会被拒绝。
 *
 * 真实生产环境若使用其它认证域名，必须在这里补充，而不是放开为"任意 HTTPS"。
 */
export const REAL_NAME_PROVIDER_HOSTS = ['aliyun.com', 'alicdn.com', 'aliyuncs.com'] as const;

export function isRealNameProviderHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  // The provider redirects the Aliyun short link to Ant Group's identity page.
  if (host === 'render.antgroup.com') return true;
  return REAL_NAME_PROVIDER_HOSTS.some(suffix => host === suffix || host.endsWith(`.${suffix}`));
}

function sameOrigin(candidate: string, expected: string): boolean {
  const left = secureRealNameUrl(candidate);
  const right = secureRealNameUrl(expected);
  return !!left && !!right
    && left.protocol === right.protocol
    && left.hostname.toLowerCase() === right.hostname.toLowerCase()
    && (left.port || '443') === (right.port || '443');
}

export type RealNameNavigationPolicy = {
  /** 服务端返回的认证起始地址（由后端向阿里云申请）。 */
  certifyUrl: string;
  /** 服务端配置的回跳地址（results 页面）。 */
  returnUrl: string;
};

/**
 * 认证 WebView 允许的跳转：
 *  - about:blank（WebView 初始空页）；
 *  - 认证服务商域名（阿里云及 render.antgroup.com）；
 *  - 认证起始地址的完全同源页面（兼容服务端返回的其他域名）；
 *  - 配置的回跳地址（含其查询参数前缀，由 isRealNameReturnUrl 校验）。
 * 其余一律阻止，避免在认证界面打开任意 HTTPS 站点。
 */
export function allowedRealNameNavigation(candidate: string, policy: RealNameNavigationPolicy): boolean {
  if (candidate === 'about:blank') return true;
  if (policy.returnUrl && isRealNameReturnUrl(candidate, policy.returnUrl)) return true;
  if (policy.certifyUrl && sameOrigin(candidate, policy.certifyUrl)) return true;
  const url = secureRealNameUrl(candidate);
  return !!url && isRealNameProviderHost(url.hostname);
}
