/** Parse only secure web addresses without embedded credentials. */
export function secureRealNameUrl(value: string): URL | null {
  // React Native's URL implementation is intentionally permissive, so reject
  // malformed authorities and backslashes before parsing on either platform.
  if (!/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(?=[/?#]|$)/i.test(value) || /[\\\s]/.test(value)) return null;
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
  for (const [name, value] of expected.searchParams) {
    if (!actual.searchParams.getAll(name).includes(value)) return false;
  }
  return true;
}
