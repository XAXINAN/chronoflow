/**
 * 外部链接安全校验。
 *
 * 纪灵（AI）回复是基于用户日历自由文本生成的**不可信内容**。
 * 在 IM 场景下，任何未经确认的外跳都可能导致钓鱼或 APK 下载。
 * 因此：只允许 http/https，且长度受限；其余协议一律拒绝。
 *
 * 独立成纯模块，便于单测（不依赖 React Native）。
 */
export const MAX_URL_LENGTH = 2048;

export function isSafeExternalUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  const value = url.trim();
  if (!value || value.length > MAX_URL_LENGTH) return false;
  // 拒绝易产生歧义的反斜杠、空白和内嵌凭据，再由 URL 解析校验端口等格式。
  const authority = /^https?:\/\/(?:\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?(?=[/?#]|$)/i.exec(value);
  if (/[\\\s]/.test(value) || !authority || (authority[1] !== undefined && Number(authority[1]) > 65535)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !!parsed.hostname && !parsed.username && !parsed.password;
  } catch { return false; }
}
