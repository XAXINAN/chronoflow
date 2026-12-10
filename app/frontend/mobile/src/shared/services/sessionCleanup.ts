/** Attempt both independent cleanup steps and report which one failed. */
export async function clearPersistedSession(removeToken: () => Promise<void>, removePreferences: () => Promise<void>) {
  let tokenCleared = false;
  let preferencesCleared = false;
  try { await removeToken(); tokenCleared = true; } catch { /* Report failure to the caller. */ }
  try { await removePreferences(); preferencesCleared = true; } catch { /* Report failure to the caller. */ }
  return { tokenCleared, preferencesCleared };
}
