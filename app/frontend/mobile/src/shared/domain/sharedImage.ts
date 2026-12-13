export type SharedImage = {
  /** 应用缓存中的本地图片，file:// 地址。 */
  uri: string;
  name: string;
  mimeType: string;
  size: number;
};

/**
 * 解析原生分享模块返回的 JSON。只接受本地 file:// 图片，避免把外部 URI
 * 或任意内容当作附件上传。
 */
export function parseSharedImagePayload(raw: string | null | undefined): SharedImage | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.uri !== 'string' || !item.uri.startsWith('file://')) return null;
  if (typeof item.name !== 'string' || !item.name.trim()) return null;
  if (typeof item.mimeType !== 'string' || !item.mimeType.startsWith('image/')) return null;
  if (!Number.isSafeInteger(item.size) || (item.size as number) <= 0) return null;
  return {
    uri: item.uri,
    name: item.name.trim(),
    mimeType: item.mimeType,
    size: item.size as number,
  };
}
