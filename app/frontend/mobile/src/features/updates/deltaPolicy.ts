export type DeltaInfo = {
  from_version_code: number;
  base_sha256: string;
  download_url: string;
  sha256: string;
  size_bytes: number;
};

/**
 * 差量包只有在「版本号一致」且「已安装 APK 的 SHA-256 与 base_sha256 一致」时才命中。
 * 读不到本机摘要（installedBaseSha256 为空）时一律回退完整包，避免在下载前高估可用的差量大小。
 */
export function selectDelta(value: unknown, currentVersion: number, fullSize: number, installedBaseSha256: string | null): DeltaInfo | null {
  if (!Array.isArray(value)) return null;
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const patch = item as Partial<DeltaInfo>;
    if (patch.from_version_code !== currentVersion || !Number.isSafeInteger(patch.from_version_code) ||
        typeof patch.base_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(patch.base_sha256) ||
        typeof patch.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(patch.sha256) ||
        typeof patch.download_url !== 'string' || !/^https:\/\/chronocloud\.top\/downloads\/[^?#]+\.cfdelta$/.test(patch.download_url) ||
        !Number.isSafeInteger(patch.size_bytes) || (patch.size_bytes ?? 0) < 1 || (patch.size_bytes ?? 0) >= fullSize) continue;
    if (typeof installedBaseSha256 !== 'string' || installedBaseSha256 !== patch.base_sha256) continue;
    return patch as DeltaInfo;
  }
  return null;
}

/** 命中差量时返回差量大小，否则回退完整包大小。 */
export function plannedTransferBytes(value: unknown, currentVersion: number, fullSize: number, installedBaseSha256: string | null): number {
  return selectDelta(value, currentVersion, fullSize, installedBaseSha256)?.size_bytes ?? fullSize;
}
