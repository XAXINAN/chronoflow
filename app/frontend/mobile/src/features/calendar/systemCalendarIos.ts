import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SystemCalendarPlanEntry } from './systemCalendarPlan';
import { SYSTEM_CALENDAR_CALENDAR_NAME } from './systemCalendarPlan';

/**
 * iOS 端的系统日历写入实现：走 expo-calendar（EventKit）创建/只写专用本地日历
 * 「时纪流」。与 Android 原生 CalendarSyncModule 保持同一套对外接口：
 * reconcile / reconcileEvent / deleteEvent / deleteCalendar / diagnostics / getMappedKeys。
 * 发生 key → { systemEventId, fingerprint } 的映射按 accountId 分区存在 AsyncStorage，
 * 修改和删除只影响时纪流写入的条目。
 */

type CalendarModule = typeof import('expo-calendar');
type CreateEventDetails = Parameters<CalendarModule['ExpoCalendar']['prototype']['createEvent']>[0];

import { SYSTEM_CALENDAR_IOS_MAPPING_KEY } from '../../shared/services/storageKeys';
const MAPPING_KEY = SYSTEM_CALENDAR_IOS_MAPPING_KEY;
const CALENDAR_ID_KEY = 'chronoflow-system-calendar-ios-calendar-id-v1';
const SOURCE_NOTE = '来自时纪流';

type StoredEvent = { id: string; fp: string };
type AccountMapping = Record<string, StoredEvent>;
type AllMappings = Record<string, AccountMapping>;

let queue: Promise<void> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.catch(() => undefined).then(operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function readMappings(): Promise<AllMappings> {
  try {
    const raw = await AsyncStorage.getItem(MAPPING_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const all: AllMappings = {};
    for (const [account, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const accountMap: AccountMapping = {};
      for (const [key, stored] of Object.entries(value as Record<string, unknown>)) {
        if (stored && typeof stored === 'object' && typeof (stored as StoredEvent).id === 'string' && (stored as StoredEvent).id && typeof (stored as StoredEvent).fp === 'string') {
          accountMap[key] = { id: (stored as StoredEvent).id, fp: (stored as StoredEvent).fp };
        }
      }
      if (Object.keys(accountMap).length) all[account] = accountMap;
    }
    return all;
  } catch {
    return {};
  }
}

async function writeMappings(all: AllMappings): Promise<void> {
  await AsyncStorage.setItem(MAPPING_KEY, JSON.stringify(all));
}

async function readCalendarId(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(CALENDAR_ID_KEY);
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

async function writeCalendarId(id: string): Promise<void> {
  await AsyncStorage.setItem(CALENDAR_ID_KEY, id);
}

async function ensureCalendar(Calendar: CalendarModule) {
  const cached = await readCalendarId();
  if (cached) {
    try {
      return await Calendar.ExpoCalendar.get(cached);
    } catch {
      // 日历被用户删除：重新创建。
    }
  }
  const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  const found = calendars.find(item => item.title === SYSTEM_CALENDAR_CALENDAR_NAME);
  if (found) {
    await writeCalendarId(found.id);
    return found;
  }
  const created = await Calendar.createCalendar({ title: SYSTEM_CALENDAR_CALENDAR_NAME });
  if (!created || !created.id) throw new Error('系统日历没有接受专用日历');
  await writeCalendarId(created.id);
  return created;
}

export async function iosRequestPermission(): Promise<boolean> {
  try {
    const Calendar = await import('expo-calendar');
    const current = await Calendar.getCalendarPermissions();
    if (current.granted) return true;
    const next = await Calendar.requestCalendarPermissions();
    return next.granted === true;
  } catch {
    return false;
  }
}

export async function iosDiagnostics(): Promise<string> {
  try {
    const Calendar = await import('expo-calendar');
    const permission = await Calendar.getCalendarPermissions();
    let calendarId = 0;
    if (permission.granted) {
      try {
        await ensureCalendar(Calendar);
        calendarId = 1;
      } catch {
        calendarId = 0;
      }
    }
    return JSON.stringify({
      readGranted: permission.granted === true,
      writeGranted: permission.granted === true,
      calendarId,
    });
  } catch {
    return JSON.stringify({ readGranted: false, writeGranted: false, calendarId: 0 });
  }
}

function joinLocation(parts: Array<string | null | undefined>): string | null {
  const cleaned = Array.from(new Set(
    parts.map(value => (typeof value === 'string' ? value.trim() : '')).filter(Boolean),
  ));
  return cleaned.length ? cleaned.join(' · ') : null;
}

function buildDetails(Calendar: CalendarModule, payload: SystemCalendarPlanEntry): CreateEventDetails {
  const start = new Date(payload.startMillis);
  const end = new Date(payload.endMillis);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    throw new Error('日程时间格式不正确');
  }
  const note = payload.description ?? '';
  const notes = note.trim() ? `${note}\n\n${SOURCE_NOTE}` : SOURCE_NOTE;
  return {
    title: payload.title,
    startDate: start,
    endDate: end,
    allDay: payload.allDay,
    location: joinLocation([payload.locationName, payload.locationDetail, payload.locationAddress]),
    notes,
  };
}

async function applyEntry(
  Calendar: CalendarModule,
  calendar: InstanceType<CalendarModule['ExpoCalendar']>,
  accountMap: AccountMapping,
  entry: SystemCalendarPlanEntry,
): Promise<void> {
  const details = buildDetails(Calendar, entry);
  const existing = accountMap[entry.key];
  if (existing) {
    if (existing.fp === entry.fingerprint) return;
    try {
      const stored = await Calendar.ExpoCalendarEvent.get(existing.id);
      await stored.update(details);
      existing.fp = entry.fingerprint;
      return;
    } catch (error) {
      if ((error as { code?: string }).code !== 'ERR_EVENT_NOT_FOUND') throw error;
      // 系统事件被用户删除：重新创建。
    }
  }
  const created = await calendar.createEvent(details);
  if (!created || !created.id) throw new Error('系统日历没有接受这条日程');
  accountMap[entry.key] = { id: created.id, fp: entry.fingerprint };
}

async function deleteMappedEvent(Calendar: CalendarModule, systemId: string): Promise<void> {
  try {
    const event = await Calendar.ExpoCalendarEvent.get(systemId);
    if (event.recurrenceRule) await event.getOccurrenceSync({ futureEvents: true }).delete();
    else await event.delete();
  } catch (error) {
    if ((error as { code?: string }).code !== 'ERR_EVENT_NOT_FOUND') throw error;
  }
}

export function iosReconcile(accountId: number, planJson: string): Promise<string> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    if (!Number.isInteger(accountId) || accountId <= 0) throw new Error('无效账号编号');
    const items = JSON.parse(planJson) as SystemCalendarPlanEntry[];
    if (!Array.isArray(items)) throw new Error('无效同步计划');
    const calendar = await ensureCalendar(Calendar);
    const all = await readMappings();
    const accountKey = String(accountId);
    const accountMap: AccountMapping = all[accountKey] ?? {};
    const desired = new Set<string>();
    for (const entry of items) {
      if (typeof entry.key !== 'string' || typeof entry.fingerprint !== 'string' || !Number.isFinite(entry.startMillis)) throw new Error('无效同步条目');
      if (desired.has(entry.key)) throw new Error('日程时间重复');
      desired.add(entry.key);
      await applyEntry(Calendar, calendar, accountMap, entry);
    }
    for (const key of Object.keys(accountMap)) {
      if (!desired.has(key)) {
        await deleteMappedEvent(Calendar, accountMap[key].id);
        delete accountMap[key];
      }
    }
    if (Object.keys(accountMap).length) all[accountKey] = accountMap; else delete all[accountKey];
    await writeMappings(all);
    return 'true';
  });
}

export function iosReconcileEvent(accountId: number, eventId: number, occurrencesJson: string): Promise<boolean> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    if (!Number.isInteger(accountId) || accountId <= 0) throw new Error('无效账号编号');
    if (!Number.isInteger(eventId) || eventId <= 0) throw new Error('无效日程编号');
    const items = JSON.parse(occurrencesJson) as SystemCalendarPlanEntry[];
    if (!Array.isArray(items)) throw new Error('无效日程');
    const calendar = await ensureCalendar(Calendar);
    const all = await readMappings();
    const accountKey = String(accountId);
    const accountMap: AccountMapping = all[accountKey] ?? {};
    const desired = new Set<string>();
    for (const entry of items) {
      if (entry.eventId !== eventId || typeof entry.key !== 'string' || typeof entry.fingerprint !== 'string') throw new Error('无效日程');
      if (desired.has(entry.key)) throw new Error('日程时间重复');
      desired.add(entry.key);
      await applyEntry(Calendar, calendar, accountMap, entry);
    }
    const prefix = `${eventId}@`;
    for (const key of Object.keys(accountMap)) {
      if (key.startsWith(prefix) && !desired.has(key)) {
        await deleteMappedEvent(Calendar, accountMap[key].id);
        delete accountMap[key];
      }
    }
    if (Object.keys(accountMap).length) all[accountKey] = accountMap; else delete all[accountKey];
    await writeMappings(all);
    return true;
  });
}

export function iosDeleteEvent(accountId: number, eventId: number): Promise<boolean> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    const all = await readMappings();
    const accountMap = all[String(accountId)];
    if (!accountMap) return true;
    const prefix = `${eventId}@`;
    for (const key of Object.keys(accountMap)) {
      if (key === String(eventId) || key.startsWith(prefix)) {
        await deleteMappedEvent(Calendar, accountMap[key].id);
        delete accountMap[key];
      }
    }
    if (Object.keys(accountMap).length) all[String(accountId)] = accountMap; else delete all[String(accountId)];
    await writeMappings(all);
    return true;
  });
}

export function iosDeleteCalendar(): Promise<boolean> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    const calendarId = await readCalendarId();
    if (calendarId) {
      try {
        const calendar = await Calendar.ExpoCalendar.get(calendarId);
        await calendar.delete();
      } catch {
        // 日历已不存在：忽略。
      }
    }
    await AsyncStorage.multiRemove([MAPPING_KEY, CALENDAR_ID_KEY]);
    return true;
  });
}

export async function iosMappedKeys(): Promise<string> {
  const all = await readMappings();
  const keys: string[] = [];
  for (const accountMap of Object.values(all)) {
    for (const key of Object.keys(accountMap)) keys.push(key);
  }
  return JSON.stringify(keys);
}
