import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import type { Source } from 'expo-calendar';
import { Platform } from 'react-native';
import type { EventItem } from '../../shared/models/api';
import type { SystemCalendarOccurrence, SystemCalendarState } from './systemCalendarPlan';
import {
  SYSTEM_CALENDAR_TITLE,
  parseSystemCalendarState,
  planSystemCalendarOccurrences,
  planSystemCalendarSync,
} from './systemCalendarPlan';

const ENABLED_KEY = 'chronoflow-system-calendar-enabled-v1';
const STATE_KEY = 'chronoflow-system-calendar-state-v1';

export type SystemCalendarSyncResult = {
  enabled: boolean;
  permissionDenied: boolean;
  calendarReady: boolean;
  created: number;
  updated: number;
  removed: number;
  failed: number;
  truncated: boolean;
};

const emptyResult = (): SystemCalendarSyncResult => ({
  enabled: false,
  permissionDenied: false,
  calendarReady: false,
  created: 0,
  updated: 0,
  removed: 0,
  failed: 0,
  truncated: false,
});

/** 同步与清理共用一个队列，避免并发操作同一本系统日历。 */
let queue: Promise<void> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.catch(() => undefined).then(operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

export async function readSystemCalendarEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(ENABLED_KEY)) === '1';
}

export async function writeSystemCalendarEnabled(enabled: boolean): Promise<void> {
  if (enabled) await AsyncStorage.setItem(ENABLED_KEY, '1');
  else await AsyncStorage.removeItem(ENABLED_KEY);
}

export async function requestSystemCalendarPermission(): Promise<boolean> {
  try {
    const current = await Calendar.getCalendarPermissions();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Calendar.requestCalendarPermissions()).granted;
  } catch {
    return false;
  }
}

async function readState(): Promise<SystemCalendarState | null> {
  try {
    return parseSystemCalendarState(await AsyncStorage.getItem(STATE_KEY));
  } catch {
    return null;
  }
}

async function writeState(state: SystemCalendarState): Promise<void> {
  await AsyncStorage.setItem(STATE_KEY, JSON.stringify(state));
}

async function removeState(): Promise<void> {
  await AsyncStorage.removeItem(STATE_KEY);
}

/**
 * 找到或创建专用的「时纪流」系统日历。
 * 优先复用已记录的日历 ID；用户手工删掉后按名称重建。
 */
async function ensureCalendar(preferredId: string | null): Promise<Calendar.ExpoCalendar | null> {
  let calendars: Calendar.ExpoCalendar[];
  try {
    calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  } catch {
    return null;
  }
  const existing = (preferredId
    ? calendars.find(calendar => calendar.id === preferredId && calendar.allowsModifications)
    : undefined)
    ?? calendars.find(calendar => calendar.title === SYSTEM_CALENDAR_TITLE && calendar.allowsModifications);
  if (existing) return existing;

  let source: Source;
  try {
    source = Platform.OS === 'ios'
      ? (await Calendar.getDefaultCalendarSync()).source
      // Android 本地账户的 type 必须是 CalendarContract.ACCOUNT_TYPE_LOCAL（"LOCAL"）。
      : { isLocalAccount: true, name: SYSTEM_CALENDAR_TITLE, type: 'LOCAL' };
  } catch {
    return null;
  }
  try {
    return await Calendar.createCalendar({
      title: SYSTEM_CALENDAR_TITLE,
      // 不传 color：Android next API 的 color 是 Int，iOS 是 UIColor，
      // 跨平台没有统一的字面量表示，交给系统使用默认颜色。
      entityType: Calendar.EntityTypes.EVENT,
      source,
      sourceId: source.id,
      name: SYSTEM_CALENDAR_TITLE,
      ownerAccount: SYSTEM_CALENDAR_TITLE,
      accessLevel: Calendar.CalendarAccessLevel.OWNER,
    });
  } catch {
    return null;
  }
}

type EventDetails = {
  title: string;
  startDate: Date;
  endDate: Date;
  allDay: boolean;
  location: string | null;
  notes: string;
};

function detailsOf(occurrence: SystemCalendarOccurrence): EventDetails {
  return {
    title: occurrence.title,
    startDate: occurrence.start,
    endDate: occurrence.end,
    allDay: false,
    location: occurrence.location,
    notes: occurrence.notes ?? '',
  };
}

async function deleteCalendar(state: SystemCalendarState): Promise<boolean> {
  try {
    const calendar = await Calendar.ExpoCalendar.get(state.calendarId);
    await calendar.delete();
    return true;
  } catch {
    return false;
  }
}

async function deleteStoredEvents(state: SystemCalendarState): Promise<void> {
  for (const entry of Object.values(state.entries)) {
    try {
      const event = await Calendar.ExpoCalendarEvent.get(entry.systemId);
      await event.delete();
    } catch {
      // 事件已不存在或无权访问：继续清理其余记录。
    }
  }
}

async function reconcile(events: EventItem[], accountId: number): Promise<SystemCalendarSyncResult> {
  const result = emptyResult();
  if (!(await readSystemCalendarEnabled())) return result;
  result.enabled = true;

  try {
    const permission = await Calendar.getCalendarPermissions();
    if (!permission.granted) {
      result.permissionDenied = true;
      return result;
    }
  } catch {
    result.permissionDenied = true;
    return result;
  }

  let state = await readState();
  // 账号切换时不能把上一个账号的日程留在桌面/系统日历里。
  if (state && state.accountId !== accountId) {
    if (!(await deleteCalendar(state))) await deleteStoredEvents(state);
    await removeState();
    state = null;
  }

  const calendar = await ensureCalendar(state?.calendarId ?? null);
  if (!calendar) return result;
  result.calendarReady = true;

  const plan = planSystemCalendarOccurrences(events, new Date());
  result.truncated = plan.truncated;
  // 专用日历被用户删除后重建时，旧记录指向已不存在的事件，必须全部重新创建。
  const entries = state && state.calendarId === calendar.id ? { ...state.entries } : {};
  const actions = planSystemCalendarSync(plan.occurrences, entries);
  let unsaved = 0;
  const persist = async () => {
    await writeState({ calendarId: calendar.id, accountId, entries });
    unsaved = 0;
  };
  // 创建/更新/删除都串行执行：系统日历接口在部分机型上不允许并发写入。
  for (const action of actions) {
    if (action.type === 'create') {
      try {
        const created = await calendar.createEvent(detailsOf(action.occurrence));
        entries[action.occurrence.key] = {
          systemId: created.id,
          fingerprint: action.occurrence.fingerprint,
        };
        result.created += 1;
        unsaved += 1;
      } catch {
        result.failed += 1;
      }
    } else if (action.type === 'update') {
      try {
        const target = await Calendar.ExpoCalendarEvent.get(action.systemId);
        await target.update(detailsOf(action.occurrence));
        entries[action.occurrence.key] = {
          systemId: action.systemId,
          fingerprint: action.occurrence.fingerprint,
        };
        result.updated += 1;
        unsaved += 1;
      } catch {
        result.failed += 1;
      }
    } else {
      let target: Calendar.ExpoCalendarEvent;
      try {
        target = await Calendar.ExpoCalendarEvent.get(action.systemId);
      } catch {
        // 事件已被用户删除或随日历一起消失：丢弃记录，避免永久重试。
        delete entries[action.key];
        unsaved += 1;
        continue;
      }
      try {
        await target.delete();
        delete entries[action.key];
        result.removed += 1;
        unsaved += 1;
      } catch {
        result.failed += 1;
      }
    }
    // 一次同步可能写入数百条事件；定期落盘，降低进程中断后重复创建的概率。
    if (unsaved >= 20) await persist();
  }

  await persist();
  return result;
}

/**
 * 把个人日程同步到系统日历。幂等：每次以当前事件和上次记录做差量。
 * 返回结果而不是抛错，后台同步失败不应打断 App 主流程。
 */
export function syncSystemCalendar(events: EventItem[], accountId: number): Promise<SystemCalendarSyncResult> {
  return enqueue(() => reconcile(events, accountId));
}

/**
 * 删除专用系统日历及其中已同步的事件。退出登录、关闭同步和切换账号时调用。
 * 不删除用户的其他日历；权限被撤销或日历已被用户删除时静默结束。
 */
export function clearSystemCalendarData(): Promise<void> {
  return enqueue(async () => {
    const state = await readState();
    if (state) {
      if (!(await deleteCalendar(state))) await deleteStoredEvents(state);
    }
    await removeState();
  });
}
