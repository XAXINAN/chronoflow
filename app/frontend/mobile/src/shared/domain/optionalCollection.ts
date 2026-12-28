export type OptionalCollectionResult<T> = { ok: true; items: T[] } | { ok: false };

export async function settleOptionalCollection<T>(load: () => Promise<T[]>): Promise<OptionalCollectionResult<T>> {
  try {
    return { ok: true, items: await load() };
  } catch {
    return { ok: false };
  }
}
