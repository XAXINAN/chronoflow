/** Storage operations required by the session token lifecycle. */
export type TokenStorage = {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  remove(): Promise<void>;
};

export function createTokenStore(legacy: TokenStorage, secure: TokenStorage | null) {
  let pending: Promise<unknown> = Promise.resolve();
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  }
  return {
    get(): Promise<string | null> { return serialize(async () => {
      if (!secure) return legacy.get();
      const token = await secure.get();
      if (token) {
        // A prior migration may have been interrupted after the secure write.
        if (await legacy.get()) await legacy.remove();
        return token;
      }
      const oldToken = await legacy.get();
      if (oldToken) {
        await secure.set(oldToken);
        await legacy.remove();
      }
      return oldToken;
    }); },
    set(token: string): Promise<void> { return serialize(async () => {
      if (!secure) return legacy.set(token);
      await secure.set(token);
      try {
        await legacy.remove();
      } catch (error) {
        // Best-effort rollback avoids restoring a token after a failed sign-in.
        try { await secure.remove(); } catch { /* Preserve the original failure. */ }
        throw error;
      }
    }); },
    remove(): Promise<void> { return serialize(async () => {
      if (!secure) return legacy.remove();
      // Delete plaintext first, but still attempt secure deletion on failure.
      try { await legacy.remove(); } finally { await secure.remove(); }
    }); },
  };
}
