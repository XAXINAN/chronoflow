/**
 * 头像选择的大小 / 类型判定（纯函数，可单元测试）。
 *
 * 处理后的图片大小和类型检查；上传授权使用实际 Blob 的字节数。
 */

/** 处理后的上传文件目标上限，与服务端默认值一致（5 MiB）。 */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AvatarMime = (typeof AVATAR_MIME_TYPES)[number];

const EXTENSION_MIME: Record<string, AvatarMime> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/**
 * 归一化 MIME：
 * 1. 优先使用平台声明值（去掉 `; charset=` 之类的参数）；
 * 2. 平台缺失时按文件扩展名推断（常见于 Android 裁剪输出）；
 * 3. 都不支持（gif / heic / 未知）返回 null，由调用方给出明确提示。
 */
export function normalizeAvatarMime(declared: string | null | undefined, fileName?: string | null): AvatarMime | null {
  const clean = typeof declared === 'string' ? declared.split(';')[0].trim().toLowerCase() : '';
  if (clean === 'image/jpg') return 'image/jpeg';
  if ((AVATAR_MIME_TYPES as readonly string[]).includes(clean)) return clean as AvatarMime;
  // A concrete unsupported image type must not be disguised by a misleading file extension.
  if (clean.startsWith('image/')) return null;
  const name = typeof fileName === 'string' ? fileName.trim().toLowerCase() : '';
  const match = /\.([a-z0-9]+)$/.exec(name);
  if (!match) return null;
  return EXTENSION_MIME[match[1]] ?? null;
}

export type AvatarSizeCheck =
  | { status: 'ok'; bytes: number }
  | { status: 'unknown' }
  | { status: 'invalid'; bytes: number }
  | { status: 'too-large'; bytes: number };

/** 判定一个字节数；未知（undefined/NaN）与 0 必须区分开，前者允许回退读取，后者是坏数据。 */
export function classifyAvatarSize(size: number | null | undefined, maxBytes: number = AVATAR_MAX_BYTES): AvatarSizeCheck {
  if (typeof size !== 'number' || !Number.isFinite(size)) return { status: 'unknown' };
  const bytes = Math.floor(size);
  if (bytes <= 0) return { status: 'invalid', bytes };
  if (bytes > maxBytes) return { status: 'too-large', bytes };
  return { status: 'ok', bytes };
}

export function formatMegabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

/**
 * 把异步头像操作的结果合并进**最新**账号状态（第 72 项）。
 *
 * 操作开始时捕获的 account 可能已经过期：期间资料可能因实名认证或其他刷新而更新。
 * 因此只写 avatar_url，并且账号 ID 必须一致（账号切换后不能把上一个账号的头像写到新账号）。
 */
export function mergeAvatarUrl<T extends { id: number; avatar_url: string | null }>(
  current: T | null,
  accountId: number,
  avatarUrl: string | null,
): T | null {
  if (!current || current.id !== accountId) return current;
  return { ...current, avatar_url: avatarUrl };
}
