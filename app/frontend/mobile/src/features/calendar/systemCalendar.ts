import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import type { EventItem, TodoItem } from '../../shared/models/api';
import * as iosCalendar from './systemCalendarIos';
import {
  buildSystemCalendarEvent,
  buildSystemCalendarTask,
  planSystemCalendarSync,
  systemCalendarFingerprint,
} from './systemCalendarPlan';
import type { SystemCalendarEvent } from './systemCalendarPlan';

/**
 * 系统日历单向导出的 JS 门面（平台分流模式）。
 *
 * - Android：原生 CalendarSyncModule 用 CalendarContract 写入主日历；
 * - iOS：expo-calendar（EventKit）写入系统默认日历；
 * 事件 id 与系统日历 id 的对应关系分别由原生模块 / AsyncStorage 维护。
 */
const STORAGE_KEY = 'chronoflow.system-calendar';
const FINGERPRINT_KEY = 'chronoflow.system-calendar-fingerprints-v1';
const NATIVE_MODULE = 'ChronoflowCalendar';

interface CalendarNativeModule {
  upsertEvent: (payloadJson: string) => Promise<unknown>;
  deleteEvent: (eventId: number) => Promise<boolean>;
  clearAll: () => Promise<boolean>;
  diagnostics: () => Promise<string>;
  mappedEventIds: () => Promise<string>;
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

export interface SystemCalendarSyncResult extends SystemCalendarBackfillResult {
  removed: number;
}

let enabledCache: boolean | null = null;

const iosTransport: CalendarNativeModule = {
  upsertEvent: (payloadJson) => iosCalendar.iosUpsertEvent(payloadJson),
  deleteEvent: (eventId) => iosCalendar.iosDeleteEvent(eventId),
  clearAll: () => iosCalendar.iosClearAll(),
  diagnostics: () => iosCalendar.iosDiagnostics(),
  mappedEventIds: async () => JSON.stringify(await iosCalendar.iosMappedEventIds()),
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

/**
 * 所有会改动系统日历或同步记录的操作串行执行，避免本地保存、登录回填与
 * 前台增量对账互相覆盖映射和指纹。
 */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.catch(() => undefined).then(operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function readFingerprints(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(FINGERPRINT_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

async function writeFingerprints(map: Record<string, string>): Promise<void> {
  try {
    await AsyncStorage.setItem(FINGERPRINT_KEY, JSON.stringify(map));
  } catch {
    // 指纹写入失败只会让下次同步多做一次幂等写入，不影响日历内容。
  }
}

async function forgetFingerprints(eventIds: number[]): Promise<void> {
  if (!eventIds.length) return;
  const map = await readFingerprints();
  let changed = false;
  for (const id of eventIds) {
    if (String(id) in map) {
      delete map[String(id)];
      changed = true;
    }
  }
  if (changed) await writeFingerprints(map);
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
    enabledCache = raw === '1';
  } catch {
    enabledCache = false;
  }
  return enabledCache;
}

export async function setSystemCalendarEnabled(enabled: boolean): Promise<void> {
  enabledCache = enabled;
  try {
    const SecureStore = await import('expo-secure-store');
    await SecureStore.setItemAsync(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // 存不下就只对本次运行生效；功能本身还能用，不因此拦住用户。
  }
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

async function readMappedEventIds(module: CalendarNativeModule): Promise<number[]> {
  try {
    const parsed: unknown = JSON.parse(await module.mappedEventIds());
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is number => Number.isSafeInteger(value));
  } catch {
    return [];
  }
}

/**
 * 新建 / 修改一条日程后调用。
 *
 * 失败不会抛给调用方：系统日历写不进去（没权限、没有日历账户）不该让「日程已保存」
 * 变成一次失败。返回值只用于诊断 / 设置页提示。
 */
export function syncEventToSystemCalendar(event: EventItem): Promise<boolean> {
  return enqueue(async () => {
    const module = native();
    if (!module || !(await systemCalendarEnabled())) {
      return false;
    }
    try {
      const payload = buildSystemCalendarEvent(event);
      await module.upsertEvent(JSON.stringify(payload));
      const fingerprints = await readFingerprints();
      fingerprints[String(payload.eventId)] = systemCalendarFingerprint(payload);
      await writeFingerprints(fingerprints);
      return true;
    } catch {
      return false;
    }
  });
}

/** 删除一条已经导出过的日程；没导出过也无所谓。 */
export function removeSystemCalendarEvent(eventId: number): Promise<boolean> {
  return enqueue(async () => {
    const module = native();
    if (!module || !(await systemCalendarEnabled())) {
      return false;
    }
    try {
      await module.deleteEvent(eventId);
      await forgetFingerprints([eventId]);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * 新建 / 修改待办后调用。
 *
 * 有截止时间的待办按截止日全天导出；没有截止时间的待办从今天开始、
 * 持续显示在系统日历里。完成时删除旧条目。
 */
export function syncTaskToSystemCalendar(todo: TodoItem): Promise<boolean> {
  return enqueue(async () => {
    const module = native();
    if (!module || !(await systemCalendarEnabled())) {
      return false;
    }
    try {
      const payload = buildSystemCalendarTask(todo);
      if (!payload) {
        await module.deleteEvent(-todo.id);
        await forgetFingerprints([-todo.id]);
        return true;
      }
      await module.upsertEvent(JSON.stringify(payload));
      const fingerprints = await readFingerprints();
      fingerprints[String(payload.eventId)] = systemCalendarFingerprint(payload);
      await writeFingerprints(fingerprints);
      return true;
    } catch {
      return false;
    }
  });
}

/** 删除待办时，把系统日历里对应的条目也撤掉。 */
export function removeSystemCalendarTask(taskId: number): Promise<boolean> {
  return enqueue(async () => {
    const module = native();
    if (!module || !(await systemCalendarEnabled())) {
      return false;
    }
    try {
      await module.deleteEvent(-taskId);
      await forgetFingerprints([-taskId]);
      return true;
    } catch {
      return false;
    }
  });
}

/** 关闭同步时清掉所有由时纪流写入的事件，不动用户自己记的内容。 */
export function clearSystemCalendarEvents(): Promise<boolean> {
  return enqueue(async () => {
    const module = native();
    if (!module) {
      return false;
    }
    try {
      await module.clearAll();
      await writeFingerprints({});
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * 把当前个人日程/未完成待办与系统日历做一次增量对账：
 * - 新增或修改时间窗内的条目；
 * - 删除已删除、已完成或移出时间窗的旧条目；
 * - 内容未变化的条目跳过，避免每次前台刷新都全量写入。
 */
export function syncSystemCalendar(
  events: EventItem[],
  todos: TodoItem[],
  now: Date = new Date(),
): Promise<SystemCalendarSyncResult> {
  return enqueue(async () => {
    const module = native();
    if (!module) {
      throw new Error('当前版本不支持同步到系统日历');
    }
    if (!(await systemCalendarEnabled())) {
      return { exported: 0, removed: 0, failed: 0 };
    }
    const diagnostics = await systemCalendarDiagnostics();
    if (!diagnostics?.writeGranted) {
      throw new Error('没有获得系统日历权限');
    }
    if (!diagnostics.calendarId || diagnostics.calendarId <= 0) {
      throw new Error('手机里没有可写入的日历账户');
    }

    const [mappedIds, previousFingerprints] = await Promise.all([
      readMappedEventIds(module),
      readFingerprints(),
    ]);
    const plan = planSystemCalendarSync(events, todos, mappedIds, previousFingerprints, now);
    const nextFingerprints: Record<string, string> = { ...previousFingerprints };
    let exported = 0;
    let removed = 0;
    let failed = plan.invalid;

    for (const eventId of plan.deletes) {
      try {
        await module.deleteEvent(eventId);
        delete nextFingerprints[String(eventId)];
        removed += 1;
      } catch {
        failed += 1;
      }
    }

    for (const payload of plan.upserts) {
      try {
        await module.upsertEvent(JSON.stringify(payload));
        const key = String(payload.eventId);
        nextFingerprints[key] = plan.fingerprints[key] ?? systemCalendarFingerprint(payload);
        exported += 1;
      } catch {
        failed += 1;
      }
    }

    // 只保留当前期望存在的条目指纹；写入失败的条目不会写入新指纹，下次会重试。
    for (const key of Object.keys(nextFingerprints)) {
      if (!(key in plan.fingerprints)) delete nextFingerprints[key];
    }
    await writeFingerprints(nextFingerprints);
    return { exported, removed, failed };
  });
}

/**
 * 首次开启同步（以及登录后恢复）时把时间窗内的日程和待办补进系统日历；
 * 与后续增量对账共用同一套逻辑。
 */
export async function backfillSystemCalendar(
  events: EventItem[],
  todos: TodoItem[],
): Promise<SystemCalendarBackfillResult> {
  const result = await syncSystemCalendar(events, todos);
  return { exported: result.exported, failed: result.failed };
}
