import { PermissionsAndroid, Platform } from 'react-native';
import { getNativeModule } from '../../shared/native/reactNative';
import { parseCalendarDiagnostics } from '../../shared/native/contracts';
import type { CalendarDiagnostics, CalendarNativeModule } from '../../shared/native/contracts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EventItem, TodoItem } from '../../shared/models/api';
import * as iosCalendar from './systemCalendarIos';
import { clearLegacyIosEntries } from './legacyCalendar';
import type { LegacyEntries } from './legacyCalendar';
import {
  planEventOccurrences,
  planSystemCalendarSync,
  systemCalendarBackfillWindow,
} from './systemCalendarPlan';
import { SYSTEM_CALENDAR_LEGACY_ENABLED_KEY, SYSTEM_CALENDAR_LEGACY_STATE_KEY, SYSTEM_CALENDAR_STORAGE_KEY } from '../../shared/services/storageKeys';

/**
 * 系统日历单向导出的 JS 门面（专用本地日历「时纪流」模式）。
 *
 * - Android：原生 CalendarSyncModule 创建/只写专用本地日历，映射按 accountId 分区；
 * - iOS：expo-calendar（EventKit）创建/只写专用本地日历；
 * 同步与清理共用串行队列；发生 key 与内容指纹的对账由计划器生成、原生侧落地。
 */
const STORAGE_KEY = SYSTEM_CALENDAR_STORAGE_KEY;
const LEGACY_ENABLED_KEY = SYSTEM_CALENDAR_LEGACY_ENABLED_KEY;
const LEGACY_STATE_KEY = SYSTEM_CALENDAR_LEGACY_STATE_KEY;

export interface SystemCalendarSyncResult {
  exported: number;
  truncated: boolean;
}

let enabledCache: boolean | null = null;
let activeCalendarAccount: number | null = null;
let calendarCleanup: Promise<unknown> = Promise.resolve();

export function setSystemCalendarAccount(accountId: number | null): void {
  activeCalendarAccount = accountId;
}

const iosTransport: CalendarNativeModule = {
  reconcile: (accountId, planJson) => iosCalendar.iosReconcile(accountId, planJson),
  reconcileEvent: (accountId, eventId, occurrencesJson) => iosCalendar.iosReconcileEvent(accountId, eventId, occurrencesJson),
  deleteEvent: (accountId, eventId) => iosCalendar.iosDeleteEvent(accountId, eventId),
  deleteCalendar: () => iosCalendar.iosDeleteCalendar(),
  diagnostics: () => iosCalendar.iosDiagnostics(),
  getMappedKeys: () => iosCalendar.iosMappedKeys(),
};

function native(): CalendarNativeModule | null {
  if (Platform.OS === 'android') {
    return getNativeModule('ChronoflowCalendar');
  }
  if (Platform.OS === 'ios') {
    return iosTransport;
  }
  return null;
}

/** 当前构建里有没有系统日历能力（旧 Android 安装包 / Web 没有）。 */
export function systemCalendarAvailable(): boolean {
  return native() !== null;
}

/** 用户是否开启「同步到系统日历」。读不到一律按关闭处理。 */
export async function systemCalendarEnabled(): Promise<boolean> {
  if (enabledCache !== null) {
    return enabledCache;
  }
  try {
    const SecureStore = await import('expo-secure-store');
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    enabledCache = raw === '1' || (raw === null && await AsyncStorage.getItem(LEGACY_ENABLED_KEY) === '1');
  } catch {
    enabledCache = false;
  }
  return enabledCache;
}

export async function setSystemCalendarEnabled(enabled: boolean): Promise<void> {
  const SecureStore = await import('expo-secure-store');
  await SecureStore.setItemAsync(STORAGE_KEY, enabled ? '1' : '0');
  enabledCache = enabled;
}

const READ_CALENDAR = 'android.permission.READ_CALENDAR';
const WRITE_CALENDAR = 'android.permission.WRITE_CALENDAR';

/** 申请系统日历权限：Android 走 READ/WRITE_CALENDAR，iOS 走 EventKit 授权。 */
export async function requestSystemCalendarPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    return iosCalendar.iosRequestPermission();
  }
  if (Platform.OS !== 'android') {
    return false;
  }
  try {
    const read = await PermissionsAndroid.check(READ_CALENDAR);
    const write = await PermissionsAndroid.check(WRITE_CALENDAR);
    if (read && write) {
      return true;
    }
    const result = await PermissionsAndroid.requestMultiple([READ_CALENDAR, WRITE_CALENDAR]);
    return result[READ_CALENDAR] === PermissionsAndroid.RESULTS.GRANTED
      && result[WRITE_CALENDAR] === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function systemCalendarDiagnostics(): Promise<CalendarDiagnostics | null> {
  const module = native();
  if (!module) {
    return null;
  }
  try {
    return parseCalendarDiagnostics(await module.diagnostics());
  } catch {
    return null;
  }
}

/**
 * 新建 / 修改一条日程后调用：只对账这一条日程在时间窗内的发生。
 * 失败不会抛给调用方：系统日历写不进去不该让「日程已保存」变成失败。
 */
export async function syncEventToSystemCalendar(event: EventItem): Promise<boolean> {
  await calendarCleanup;
  const module = native();
  const accountId = activeCalendarAccount;
  if (!module || accountId == null || !(await systemCalendarEnabled())) {
    return false;
  }
  try {
    const window = systemCalendarBackfillWindow();
    await module.reconcileEvent(accountId, event.id, JSON.stringify(planEventOccurrences(event, window.start, window.end)));
    return true;
  } catch {
    return false;
  }
}

/** 删除一条已经导出过的日程；没导出过也无所谓。 */
export async function removeSystemCalendarEvent(eventId: number): Promise<boolean> {
  const module = native();
  const accountId = activeCalendarAccount;
  if (!module || accountId == null || !(await systemCalendarEnabled())) {
    return false;
  }
  try {
    await module.deleteEvent(accountId, eventId);
    return true;
  } catch {
    return false;
  }
}

/**
 * 待办不再导出到系统日历（TR-MOBILE-02 仅个人日程）。
 * 保留这两个签名供旧调用方（todo / taskbar / widget）兼容，实际不做任何写入。
 */
export async function syncTaskToSystemCalendar(_todo: TodoItem): Promise<boolean> {
  return false;
}

export async function removeSystemCalendarTask(_taskId: number): Promise<boolean> {
  return false;
}

/** 全量对账：把时间窗内的个人日程同步到专用日历，返回条数与是否截断。 */
export async function reconcileSystemCalendar(events: EventItem[]): Promise<SystemCalendarSyncResult> {
  await calendarCleanup;
  const module = native();
  const accountId = activeCalendarAccount;
  if (!module || accountId == null || !(await systemCalendarEnabled())) {
    return { exported: 0, truncated: false };
  }
  const window = systemCalendarBackfillWindow();
  const plan = planSystemCalendarSync(events, window.start, window.end);
  if (!plan.entries.length) {
    return { exported: 0, truncated: false };
  }
  await module.reconcile(accountId, JSON.stringify(plan.entries));
  return { exported: plan.entries.length, truncated: plan.truncated };
}

/** Remove only events explicitly recorded by the former dedicated-calendar exporter. */
async function clearLegacySystemCalendarEvents(preserveEnabled = false): Promise<void> {
  if (preserveEnabled && await AsyncStorage.getItem(LEGACY_ENABLED_KEY) === '1') {
    const SecureStore = await import('expo-secure-store');
    await SecureStore.setItemAsync(STORAGE_KEY, '1');
  }
  const raw = await AsyncStorage.getItem(LEGACY_STATE_KEY);
  if (!raw) { await AsyncStorage.removeItem(LEGACY_ENABLED_KEY); return; }
  const state: unknown = JSON.parse(raw);
  if (!state || typeof state !== 'object') throw new Error('旧日历记录无法读取');
  const { calendarId, entries } = state as { calendarId?: unknown; entries?: unknown };
  if (typeof calendarId !== 'string' || !calendarId || !entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('旧日历记录无效');
  const ids = Object.values(entries).map(value => (value as { systemId?: unknown })?.systemId);
  if (ids.some(id => typeof id !== 'string' || !id)) throw new Error('旧日历事件记录无效');
  if (Platform.OS === 'android') {
    const module = native();
    if (!module?.removeLegacyEvents) throw new Error('当前版本无法清理旧日历');
    await module.removeLegacyEvents(calendarId, JSON.stringify(ids));
  } else if (Platform.OS === 'ios') {
    const calendar = await import('expo-calendar');
    const permission = await calendar.getCalendarPermissions();
    if (!permission.granted) throw new Error('没有获得系统日历权限');
    await clearLegacyIosEntries(calendarId, entries as LegacyEntries,
      id => calendar.ExpoCalendarEvent.get(id),
      remaining => AsyncStorage.setItem(LEGACY_STATE_KEY, JSON.stringify({ ...state, entries: remaining })));
  } else throw new Error('当前平台无法清理旧日历');
  await AsyncStorage.multiRemove([LEGACY_STATE_KEY, LEGACY_ENABLED_KEY]);
}

/**
 * 关闭同步 / 退出登录 / 切换账号 / 撤回同意：删除专用本地日历并清空映射（串行）。
 * 只动「时纪流」专用日历，不碰用户自己的日历。
 */
export function clearSystemCalendarEvents(): Promise<boolean> {
  const cleanup = calendarCleanup.then(async () => {
    const module = native();
    if (!module) return false;
    try {
      await clearLegacySystemCalendarEvents();
      await module.deleteCalendar();
      return true;
    } catch {
      return false;
    }
  });
  calendarCleanup = cleanup;
  return cleanup;
}
