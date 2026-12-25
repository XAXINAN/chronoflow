export type SharedImage = {
  /** 应用缓存中的本地图片，file:// 地址。 */
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  /** 分享被接收的时刻（epoch 毫秒）；iOS 用它在 JS 侧判 >24 小时过期。 */
  receivedAt?: number;
  /** 供识别接口使用的压缩副本；原图仍通过 uri 上传为附件。 */
  recognitionUri?: string;
  recognitionMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  recognitionSize?: number;
};

/** 待处理分享记录超过 24 小时视为过期。 */
export const SHARE_INTENT_MAX_AGE_MS = 24 * 60 * 60_000;

/** 判断一条分享是否已超过 24 小时；无有效接收时间按未过期处理（交给原生层裁决）。 */
export function isShareIntentExpired(receivedAt: number | null | undefined, now: number = Date.now()): boolean {
  if (typeof receivedAt !== 'number' || !Number.isFinite(receivedAt)) return false;
  return now - receivedAt > SHARE_INTENT_MAX_AGE_MS;
}

const RECOGNITION_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
  const result: SharedImage = {
    uri: item.uri,
    name: item.name.trim(),
    mimeType: item.mimeType,
    size: item.size as number,
  };
  if (typeof item.receivedAt === 'number' && Number.isFinite(item.receivedAt)) {
    result.receivedAt = item.receivedAt;
  }
  if (
    typeof item.recognitionUri === 'string'
    && item.recognitionUri.startsWith('file://')
    && typeof item.recognitionMimeType === 'string'
    && RECOGNITION_MIMES.has(item.recognitionMimeType)
    && Number.isSafeInteger(item.recognitionSize)
    && (item.recognitionSize as number) > 0
  ) {
    result.recognitionUri = item.recognitionUri;
    result.recognitionMimeType = item.recognitionMimeType as SharedImage['recognitionMimeType'];
    result.recognitionSize = item.recognitionSize as number;
  }
  return result;
}
