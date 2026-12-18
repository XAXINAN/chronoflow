import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SystemCalendarEvent } from './systemCalendarPlan';

/**
 * iOS 端的系统日历写入实现：走 expo-calendar（EventKit）写进系统默认日历。
 *
 * 与 Android 原生 CalendarSyncModule 保持同一套对外接口：
 * upsertEvent / deleteEvent / clearAll / diagnostics。
 * 事件 id 与系统日历事件 id 的映射存在 AsyncStorage，修改和删除只影响时纪流写入的条目。
 */

type CalendarModule = typeof import('expo-calendar');
type CreateEventDetails = Parameters<CalendarModule['ExpoCalendar']['prototype']['createEvent']>[0];

const MAPPING_KEY = 'chronoflow-system-calendar-ios-mapping-v1';
const SOURCE_NOTE = '来自时纪流';

type Mapping = Record<string, string>;

let queue: Promise<void> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.catch(() => undefined).then(operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function readMapping(): Promise<Mapping> {
  try {
    const raw = await AsyncStorage.getItem(MAPPING_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const mapping: Mapping = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value) mapping[key] = value;
    }
    return mapping;
  } catch {
    return {};
  }
}

async function writeMapping(mapping: Mapping): Promise<void> {
  await AsyncStorage.setItem(MAPPING_KEY, JSON.stringify(mapping));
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
        const calendar = Calendar.getDefaultCalendarSync();
        if (calendar && calendar.id) calendarId = 1;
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

function recurrenceRuleFor(Calendar: CalendarModule, rrule: string): NonNullable<CreateEventDetails['recurrenceRule']> | null {
  if (!rrule || !rrule.trim()) return null;
  const fields: Record<string, string> = {};
  for (const part of rrule.split(';')) {
    const index = part.indexOf('=');
    if (index > 0) fields[part.slice(0, index).trim().toUpperCase()] = part.slice(index + 1).trim();
  }
  const frequency = fields.FREQ === 'DAILY'
    ? Calendar.Frequency.DAILY
    : fields.FREQ === 'WEEKLY'
      ? Calendar.Frequency.WEEKLY
      : fields.FREQ === 'MONTHLY'
        ? Calendar.Frequency.MONTHLY
        : fields.FREQ === 'YEARLY'
          ? Calendar.Frequency.YEARLY
          : null;
  if (!frequency) return null;
  const rule: Record<string, unknown> = { frequency };
  if (fields.INTERVAL) {
    const interval = Number(fields.INTERVAL);
    if (Number.isInteger(interval) && interval > 0) rule.interval = interval;
  }
  if (fields.COUNT) {
    const count = Number(fields.COUNT);
    if (Number.isInteger(count) && count > 0) rule.occurrence = count;
  } else if (fields.UNTIL && /^\d{8}$/.test(fields.UNTIL)) {
    const year = Number(fields.UNTIL.slice(0, 4));
    const month = Number(fields.UNTIL.slice(4, 6));
    const day = Number(fields.UNTIL.slice(6, 8));
    rule.endDate = new Date(year, month - 1, day, 23, 59, 59);
  }
  return rule as NonNullable<CreateEventDetails['recurrenceRule']>;
}

function buildDetails(Calendar: CalendarModule, payload: SystemCalendarEvent): CreateEventDetails {
  const startUtc = new Date(payload.startMillis);
  const endUtc = new Date(payload.endMillis);
  if (!Number.isFinite(startUtc.getTime()) || !Number.isFinite(endUtc.getTime())) {
    throw new Error('日程时间格式不正确');
  }
  let startDate = startUtc;
  let endDate = endUtc;
  if (payload.allDay) {
    // 原生载荷的全天日期按 UTC 零点编码；iOS 用本地零点表示整天，避免偏一天。
    const startLocal = new Date(startUtc.getUTCFullYear(), startUtc.getUTCMonth(), startUtc.getUTCDate());
    let endLocal = new Date(endUtc.getUTCFullYear(), endUtc.getUTCMonth(), endUtc.getUTCDate());
    if (endLocal.getTime() <= startLocal.getTime()) {
      endLocal = new Date(startLocal.getFullYear(), startLocal.getMonth(), startLocal.getDate() + 1);
    }
    startDate = startLocal;
    endDate = endLocal;
  }
  const note = payload.description ?? '';
  const notes = note.trim() ? `${note}\n\n${SOURCE_NOTE}` : SOURCE_NOTE;
  return {
    title: payload.title,
    startDate,
    endDate,
    allDay: payload.allDay,
    location: joinLocation([payload.locationName, payload.locationDetail, payload.locationAddress]),
    notes,
    recurrenceRule: recurrenceRuleFor(Calendar, payload.rrule),
  };
}

export function iosUpsertEvent(payloadJson: string): Promise<string> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    const payload = JSON.parse(payloadJson) as SystemCalendarEvent;
    const calendar = Calendar.getDefaultCalendarSync();
    if (!calendar) throw new Error('手机里没有可写入的日历');
    const details = buildDetails(Calendar, payload);
    const mapping = await readMapping();
    const key = String(payload.eventId);
    const existingId = mapping[key];
    if (existingId) {
      try {
        const existing = await Calendar.ExpoCalendarEvent.get(existingId);
        await existing.update(details);
        return existingId;
      } catch {
        // 系统事件被用户删除或日历变更：重新创建并更新映射。
      }
    }
    const created = await calendar.createEvent(details);
    if (!created || !created.id) throw new Error('系统日历没有接受这条日程');
    mapping[key] = created.id;
    await writeMapping(mapping);
    return created.id;
  });
}

export function iosDeleteEvent(eventId: number): Promise<boolean> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    const mapping = await readMapping();
    const key = String(eventId);
    const systemId = mapping[key];
    if (!systemId) return true;
    try {
      const event = await Calendar.ExpoCalendarEvent.get(systemId);
      await event.delete();
    } catch {
      // 事件已不存在或无权访问：仍清理本地映射。
    }
    delete mapping[key];
    await writeMapping(mapping);
    return true;
  });
}

export function iosClearAll(): Promise<boolean> {
  return enqueue(async () => {
    const Calendar = await import('expo-calendar');
    const mapping = await readMapping();
    for (const systemId of Object.values(mapping)) {
      try {
        const event = await Calendar.ExpoCalendarEvent.get(systemId);
        await event.delete();
      } catch {
        // 事件已不存在或无权访问：继续清理其余映射。
      }
    }
    await AsyncStorage.removeItem(MAPPING_KEY);
    return true;
  });
}

/** 列出本机映射表中记录的导出条目 id（日程为正、待办为负），供增量对账清理过期条目。 */
export async function iosMappedEventIds(): Promise<number[]> {
  const mapping = await readMapping();
  const ids: number[] = [];
  for (const key of Object.keys(mapping)) {
    const value = Number(key);
    if (Number.isSafeInteger(value)) ids.push(value);
  }
  return ids;
}
