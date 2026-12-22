export type DeltaInfo = {
  from_version_code: number;
  base_sha256: string;
  download_url: string;
  sha256: string;
  size_bytes: number;
};

/** Ignore unsupported or invalid patches, retaining the full APK as a fallback. */
export function plannedTransferBytes(value: unknown, currentVersion: number, fullSize: number): number {
  return selectDelta(value, currentVersion, fullSize)?.size_bytes ?? fullSize;
}

export function selectDelta(value: unknown, currentVersion: number, fullSize: number): DeltaInfo | null {
  if (!Array.isArray(value)) return null;
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const patch = item as Partial<DeltaInfo>;
    if (patch.from_version_code !== currentVersion || !Number.isSafeInteger(patch.from_version_code) ||
        typeof patch.base_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(patch.base_sha256) ||
        typeof patch.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(patch.sha256) ||
        typeof patch.download_url !== 'string' || !/^https:\/\/chronocloud\.top\/downloads\/[^?#]+\.cfdelta$/.test(patch.download_url) ||
        !Number.isSafeInteger(patch.size_bytes) || (patch.size_bytes ?? 0) < 1 || (patch.size_bytes ?? 0) >= fullSize) continue;
    return patch as DeltaInfo;
  }
  return null;
}
