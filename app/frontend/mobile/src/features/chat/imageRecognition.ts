import { File } from 'expo-file-system';
import type { SharedImage } from '../../shared/domain/sharedImage';
import { api } from '../../shared/services/api';
import { toLocalOffsetString } from '../calendar/schedule';
import type { DraftKind, RecognizedDraft } from './ImageDraftScreen';

export const RECOGNITION_MAX_BASE64_LENGTH = 1_000_000;
export const RECOGNITION_MAX_RAW_BYTES = 700_000;
export type RecognitionMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function recognitionMimeFromBase64(base64: string): RecognitionMime | null {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('UklGR')) return 'image/webp';
  return null;
}

function sanitizeItems(value: unknown): RecognizedDraft[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 10).map(item => {
    const row = typeof item === 'object' && item !== null ? item as Record<string, unknown> : {};
    return {
      title: typeof row.title === 'string' ? row.title.slice(0, 200) : '',
      time: typeof row.time === 'string' ? row.time.slice(0, 40) : '',
      notes: typeof row.notes === 'string' ? row.notes.slice(0, 4000) : '',
    };
  });
}

export async function recognizeImageBase64(
  token: string,
  kind: DraftKind,
  base64: string,
  signal?: AbortSignal,
): Promise<RecognizedDraft[]> {
  if (!base64) throw new Error('没有读取到图片内容，请重试。');
  if (base64.length > RECOGNITION_MAX_BASE64_LENGTH) throw new Error('图片过大，暂不支持自动识别，可手动填写。');
  const mime = recognitionMimeFromBase64(base64);
  if (!mime) throw new Error('图片格式不受支持，请选择 JPEG、PNG 或 WebP 图片。');
  const data = await api<{ items?: unknown }>('/ai/image-draft', token, {
    method: 'POST',
    signal,
    timeoutMs: 400_000,
    body: JSON.stringify({
      kind,
      image_base64: base64,
      mime_type: mime,
      local_now: toLocalOffsetString(),
    }),
  });
  return sanitizeItems(data.items);
}

/** 系统分享识别：优先使用原生压缩副本，原图 uri 继续用于附件上传。 */
export async function recognizeSharedImage(
  token: string,
  kind: DraftKind,
  shared: SharedImage,
): Promise<RecognizedDraft[]> {
  const uri = shared.recognitionUri ?? shared.uri;
  const declaredSize = shared.recognitionUri ? shared.recognitionSize : shared.size;
  if (declaredSize != null && declaredSize > RECOGNITION_MAX_RAW_BYTES) {
    throw new Error('图片过大，暂不支持自动识别，可手动填写。');
  }
  let base64 = '';
  try {
    base64 = await new File(uri).base64();
  } catch {
    throw new Error('无法读取分享的图片，请重试。');
  }
  return recognizeImageBase64(token, kind, base64);
}
