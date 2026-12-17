export type LegacyEntry = { systemId: string; [key: string]: unknown };
export type LegacyEntries = Record<string, LegacyEntry>;

type LegacyEvent = { calendarId: string; delete: () => Promise<unknown> };

/** Delete only recorded events in the recorded calendar, checkpointing each ID. */
export async function clearLegacyIosEntries(
  calendarId: string,
  entries: LegacyEntries,
  getEvent: (id: string) => Promise<LegacyEvent>,
  persist: (remaining: LegacyEntries) => Promise<void>,
): Promise<void> {
  const pending = { ...entries };
  for (const id of new Set(Object.values(entries).map(entry => entry.systemId))) {
    try {
      const event = await getEvent(id);
      if (event.calendarId === calendarId) await event.delete();
    } catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ERR_EVENT_NOT_FOUND') throw error;
    }
    for (const [key, value] of Object.entries(pending)) {
      if (value.systemId === id) delete pending[key];
    }
    await persist({ ...pending });
  }
}
