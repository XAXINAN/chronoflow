import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EventItem, TodoItem } from '../../shared/models/api';
import * as iosCalendar from './systemCalendarIos';
import { clearLegacyIosEntries } from './legacyCalendar';
import type { LegacyEntries } from './legacyCalendar';
import { calendarSelectionFromMappingKeys, emptyCalendarSelection, isCalendarItemSelected, mergeCalendarSelection, normalizeCalendarSelection } from './systemCalendarSelection';
import type { CalendarSelection } from './systemCalendarSelection';
import {
  buildSelectedSystemCalendarTask,
  systemCalendarBackfillWindow,
  selectedSystemCalendarEventOccurrences,
} from './systemCalendarPlan';

/**
 * 系统日历单向导出的 JS 门面（平台分流模式）。
 *
 * - Android：原生 CalendarSyncModule 用 CalendarContract 写入主日历；
 * - iOS：expo-calendar（EventKit）写入系统默认日历；
 * 事件 id 与系统日历 id 的对应关系分别由原生模块 / AsyncStorage 维护。
 */
const STORAGE_KEY = 'chronoflow.system-calendar';
const NATIVE_MODULE = 'ChronoflowCalendar';
const LEGACY_ENABLED_KEY = 'chronoflow-system-calendar-enabled-v1';
const LEGACY_STATE_KEY = 'chronoflow-system-calendar-state-v1';

interface CalendarNativeModule {
  upsertEvent: (payloadJson: string) => Promise<unknown>;
  replaceEventOccurrences: (eventId: number, payloadJson: string) => Promise<unknown>;
  deleteEvent: (eventId: number) => Promise<boolean>;
  clearAll: () => Promise<boolean>;
  diagnostics: () => Promise<string>;
  getMappedKeys: () => Promise<string>;
  removeLegacyEvents?: (calendarId: string, idsJson: string) => Promise<boolean>;
}

interface CalendarDiagnostics {
  readGranted: boolean;
  writeGranted: boolean;
  calendarId: number;
}

export interface SystemCalendarBackfillResult {
  exported: number;
  failed: number;
}

let enabledCache: boolean | null = null;
let activeCalendarAccount: number | null = null;
let selectionWrites: Promise<void> = Promise.resolve();
let calendarCleanup: Promise<unknown> = Promise.resolve();
const SELECTION_KEY = 'chronoflow-system-calendar-selection-v1';
const selectionInitializations = new Map<number, Promise<CalendarSelection>>();

export function setSystemCalendarAccount(accountId: number | null): void {
  activeCalendarAccount = accountId;
}

export async function systemCalendarSelection(accountId: number): Promise<CalendarSelection> {
  await calendarCleanup;
  if (activeCalendarAccount !== accountId) throw new Error('账号已切换，请重试');
  const key = `${SELECTION_KEY}:${accountId}`;
  const existing = await AsyncStorage.getItem(key);
  if (existing) return normalizeCalendarSelection(JSON.parse(existing));
  const pending = selectionInitializations.get(accountId);
  if (pending) return pending;
  const init = (async () => {
    const again = await AsyncStorage.getItem(key);
    if (again) return normalizeCalendarSelection(JSON.parse(again));
    let selected = emptyCalendarSelection();
    if (await systemCalendarEnabled()) {
      const module = native();
      if (!module?.getMappedKeys) throw new Error('无法读取原有日历同步记录');
      selected = calendarSelectionFromMappingKeys(JSON.parse(await module.getMappedKeys()));
    }
    if (activeCalendarAccount !== accountId) throw new Error('账号已切换，请重试');
    await AsyncStorage.setItem(key, JSON.stringify(selected));
    return selected;
  })();
  selectionInitializations.set(accountId, init);
  try { return await init; } finally { selectionInitializations.delete(accountId); }
}

export async function addSystemCalendarSelection(accountId: number, incoming: CalendarSelection): Promise<CalendarSelection> {
  let result = emptyCalendarSelection();
  const update = selectionWrites.catch(() => undefined).then(async () => {
    if (activeCalendarAccount !== accountId) throw new Error('账号已切换，请重试');
    result = mergeCalendarSelection(await systemCalendarSelection(accountId), incoming);
    if (activeCalendarAccount !== accountId) throw new Error('账号已切换，请重试');
    await AsyncStorage.setItem(`${SELECTION_KEY}:${accountId}`, JSON.stringify(result));
  });
  selectionWrites = update.then(() => undefined, () => undefined);
  await update;
  return result;
}

async function selectedForCurrentAccount(kind: 'event' | 'todo', id: number): Promise<boolean> {
  const accountId = activeCalendarAccount;
  if (accountId == null) return false;
  try {
    const selected = await systemCalendarSelection(accountId);
    return activeCalendarAccount === accountId && isCalendarItemSelected(selected, kind, id);
  } catch { return false; }
}

const iosTransport: CalendarNativeModule = {
  upsertEvent: (payloadJson) => iosCalendar.iosUpsertEvent(payloadJson),
  replaceEventOccurrences: (eventId, payloadJson) => iosCalendar.iosReplaceEventOccurrences(eventId, payloadJson),
  deleteEvent: (eventId) => iosCalendar.iosDeleteEvent(eventId),
  clearAll: () => iosCalendar.iosClearAll(),
  diagnostics: () => iosCalendar.iosDiagnostics(),
  getMappedKeys: () => iosCalendar.iosMappedKeys(),
};

function native(): CalendarNativeModule | null {
  if (Platform.OS === 'android') {
    return (NativeModules[NATIVE_MODULE] as CalendarNativeModule | undefined) ?? null;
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
    return JSON.parse(await module.diagnostics()) as CalendarDiagnostics;
  } catch {
    return null;
  }
}

/**
 * 新建 / 修改一条日程后调用。
 *
 * 失败不会抛给调用方：系统日历写不进去（没权限、没有日历账户）不该让「日程已保存」
 * 变成一次失败。返回值只用于诊断 / 设置页提示。
 */
export async function syncEventToSystemCalendar(event: EventItem): Promise<boolean> {
  await calendarCleanup;
  const module = native();
  if (!module || !(await systemCalendarEnabled()) || !(await selectedForCurrentAccount('event', event.id))) {
    return false;
  }
  try {
    const window = systemCalendarBackfillWindow();
    await module.replaceEventOccurrences(event.id, JSON.stringify(selectedSystemCalendarEventOccurrences(event, window.start, window.end)));
    return true;
  } catch {
    return false;
  }
}

/** 删除一条已经导出过的日程；没导出过也无所谓。 */
export async function removeSystemCalendarEvent(eventId: number): Promise<boolean> {
  const module = native();
  if (!module || !(await systemCalendarEnabled())) {
    return false;
  }
  try {
    await module.deleteEvent(eventId);
    return true;
  } catch {
    return false;
  }
}

/**
 * 新建 / 修改待办后调用。
 *
 * 有截止时间的待办按截止日全天导出；没有截止时间的待办从今天开始、
 * 持续显示在系统日历里。完成时删除旧条目。
 */
export async function syncTaskToSystemCalendar(todo: TodoItem): Promise<boolean> {
  await calendarCleanup;
  const module = native();
  if (!module || !(await systemCalendarEnabled()) || !(await selectedForCurrentAccount('todo', todo.id))) {
    return false;
  }
  try {
    const payload = buildSelectedSystemCalendarTask(todo);
    if (!payload) {
      await module.deleteEvent(-todo.id);
      return true;
    }
    await module.upsertEvent(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/** 删除待办时，把系统日历里对应的条目也撤掉。 */
export async function removeSystemCalendarTask(taskId: number): Promise<boolean> {
  const module = native();
  if (!module || !(await systemCalendarEnabled())) {
    return false;
  }
  try {
    await module.deleteEvent(-taskId);
    return true;
  } catch {
    return false;
  }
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

/** 关闭同步时清掉所有由时纪流写入的事件，不动用户自己记的内容。 */
export function clearSystemCalendarEvents(): Promise<boolean> {
  const cleanup = calendarCleanup.then(async () => {
    const module = native();
    if (!module) return false;
    try {
      await clearLegacySystemCalendarEvents();
      await module.clearAll();
      return true;
    } catch {
      return false;
    }
  });
  calendarCleanup = cleanup;
  return cleanup;
}

/**
 * 首次开启同步（以及登录后恢复）时把时间窗内的日程和待办补进系统日历。
 *
 * 重复日程按应用规则展开，以保留跳过日期和月底日期。
 */
export async function backfillSystemCalendar(
  events: EventItem[],
  todos: TodoItem[],
): Promise<SystemCalendarBackfillResult> {
  await calendarCleanup;
  const module = native();
  if (!module) {
    throw new Error('当前版本不支持同步到系统日历');
  }
  const accountId = activeCalendarAccount;
  if (accountId == null) throw new Error('请先登录');
  const selected = await systemCalendarSelection(accountId);
  const selectedEvents = events.filter(event => isCalendarItemSelected(selected, 'event', event.id));
  const selectedTodos = todos.filter(todo => isCalendarItemSelected(selected, 'todo', todo.id));
  if (!selectedEvents.length && !selectedTodos.length) return { exported: 0, failed: 0 };
  const diagnostics = await systemCalendarDiagnostics();
  if (!diagnostics?.writeGranted) throw new Error('没有获得系统日历权限');
  if (!diagnostics.calendarId || diagnostics.calendarId <= 0) throw new Error('手机里没有可写入的日历账户');

  const window = systemCalendarBackfillWindow();
  let exported = 0;
  let failed = 0;
  for (const event of selectedEvents) {
    if (activeCalendarAccount !== accountId) throw new Error('账号已切换');
    try {
      const occurrences = selectedSystemCalendarEventOccurrences(event, window.start, window.end);
      if (!occurrences.length) { failed += 1; continue; }
      await module.replaceEventOccurrences(event.id, JSON.stringify(occurrences));
      exported += 1;
    } catch { failed += 1; }
  }
  for (const todo of selectedTodos) {
    if (activeCalendarAccount !== accountId) throw new Error('账号已切换');
    try {
      const payload = buildSelectedSystemCalendarTask(todo);
      if (payload) { await module.upsertEvent(JSON.stringify(payload)); exported += 1; }
      else await module.deleteEvent(-todo.id);
    } catch { failed += 1; }
  }
  return { exported, failed };
}
