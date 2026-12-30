/**
 * 原生桥接契约（不依赖 react-native，可在 Node 单测中直接导入）。
 *
 * 原生模块只能通过 shared/native/reactNative.ts 访问；这里集中保存方法签名、
 * 版本约定与返回值解码器。原生侧字段或返回结构变化时必须同步本文件与对应的
 * Kotlin/Java 模块，并补 tests/native-contracts.test.mjs 中的 fixture。
 */

export const NATIVE_CONTRACT_VERSION = 1;

export interface VoiceStreamNativeModule {
  start(): Promise<{ sampleRate: number; chunkMillis: number }>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
}

export type VoiceStreamChunk = { data: string; level: number };
export const VOICE_STREAM_CHUNK_EVENT = 'ChronoflowVoiceStreamChunk';
export const VOICE_STREAM_ERROR_EVENT = 'ChronoflowVoiceStreamError';

export function parseVoiceStreamChunk(value: unknown): VoiceStreamChunk | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.data !== 'string' || !record.data) return null;
  const level = typeof record.level === 'number' && Number.isFinite(record.level) ? Math.max(0, Math.min(1, record.level)) : 0;
  return { data: record.data, level };
}


export type PendingTaskBarCompletion = {
  key: string;
  kind: 'event' | 'todo';
  source: 'personal' | 'group';
  id: number;
};

export type TaskBarDisplayModes = {
  desktopEnabled: boolean;
  statusEnabled: boolean;
  configured: boolean;
  userStopped: boolean;
  running: boolean;
  overlayPermission: boolean;
};

export const EMPTY_TASK_BAR_DISPLAY_MODES: TaskBarDisplayModes = {
  desktopEnabled: false,
  statusEnabled: false,
  configured: false,
  userStopped: false,
  running: false,
  overlayPermission: false,
};

export interface TaskBarNativeModule {
  update(payloadJson: string): Promise<boolean>;
  clear(): Promise<boolean>;
  canDrawOverlays(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  hasUsageAccess(): Promise<boolean>;
  requestUsageAccess(): Promise<boolean>;
  isIgnoringBatteryOptimizations(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  openBackgroundSettings(): Promise<boolean>;
  getDisplayModes(): Promise<unknown>;
  setDisplayModes(desktopEnabled: boolean, statusEnabled: boolean, userInitiated: boolean): Promise<boolean>;
  startOverlay(userInitiated: boolean): Promise<boolean>;
  stopOverlay(): Promise<boolean>;
  isOverlayRunning(): Promise<boolean>;
  isUserStopped(): Promise<boolean>;
  getKeepAliveEnabled(): Promise<boolean>;
  setKeepAliveEnabled(enabled: boolean): Promise<boolean>;
  getLockScreenPrivacy(): Promise<boolean>;
  setLockScreenPrivacy(hideTitles: boolean): Promise<boolean>;
  pendingCompletions(): Promise<string>;
  ackCompletions(keysJson: string): Promise<boolean>;
  diagnostics(): Promise<Record<string, unknown>>;
}

/** 解析原生待同步完成队列；旧版本或脏数据一律忽略，不抛给 UI。 */
export function parsePendingTaskBarCompletions(raw: string): PendingTaskBarCompletion[] {
  try {
    const parsed: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is PendingTaskBarCompletion => {
      if (!value || typeof value !== 'object') return false;
      const item = value as Record<string, unknown>;
      return typeof item.key === 'string'
        && (item.kind === 'event' || item.kind === 'todo')
        && (item.source === 'personal' || item.source === 'group')
        && Number.isSafeInteger(item.id)
        && Number(item.id) > 0;
    });
  } catch {
    return [];
  }
}

/** 原生返回的显示入口状态必须完整解码；缺失字段按 false 处理。 */
export function parseTaskBarDisplayModes(value: unknown): TaskBarDisplayModes {
  if (!value || typeof value !== 'object') return { ...EMPTY_TASK_BAR_DISPLAY_MODES };
  const record = value as Record<string, unknown>;
  return {
    desktopEnabled: record.desktopEnabled === true,
    statusEnabled: record.statusEnabled === true,
    configured: record.configured === true,
    userStopped: record.userStopped === true,
    running: record.running === true,
    overlayPermission: record.overlayPermission === true,
  };
}

export interface CalendarNativeModule {
  upsertEvent(payloadJson: string): Promise<unknown>;
  replaceEventOccurrences(eventId: number, payloadJson: string): Promise<unknown>;
  deleteEvent(eventId: number): Promise<boolean>;
  clearAll(): Promise<boolean>;
  diagnostics(): Promise<string>;
  getMappedKeys(): Promise<string>;
  removeLegacyEvents?(calendarId: string, idsJson: string): Promise<boolean>;
}

export type CalendarDiagnostics = {
  readGranted: boolean;
  writeGranted: boolean;
  calendarId: number;
};

export function parseCalendarDiagnostics(raw: string): CalendarDiagnostics | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.readGranted !== 'boolean'
      || typeof record.writeGranted !== 'boolean'
      || typeof record.calendarId !== 'number'
      || !Number.isFinite(record.calendarId)) return null;
    return {
      readGranted: record.readGranted,
      writeGranted: record.writeGranted,
      calendarId: record.calendarId,
    };
  } catch {
    return null;
  }
}

/** 原生返回的已映射日程 key 列表；格式损坏时抛错，由调用方保持失败语义。 */
export function parseCalendarMappedKeys(raw: string): string[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.some(value => typeof value !== 'string')) {
    throw new Error('日历映射无效');
  }
  return parsed;
}

export interface WidgetNativeModule {
  setSnapshot(json: string): Promise<boolean>;
  clear(): Promise<boolean>;
  getPendingActions(): Promise<string>;
  clearPendingActions(ids: number[]): Promise<boolean>;
  requestPin(): Promise<boolean>;
}

export function parseWidgetPendingActions(raw: string): number[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is number => Number.isSafeInteger(value));
  } catch {
    return [];
  }
}

export interface ShareNativeModule {
  consumePending(): Promise<string | null>;
  saveImageToGallery?(path: string, fileName: string, mimeType: string): Promise<boolean>;
  shareImage?(path: string, mimeType: string, fileName: string): Promise<boolean>;
}

export const SHARE_READY_EVENT = 'ChronoflowShareReady';

export type UpdateState = 'idle' | 'downloading' | 'paused' | 'failed' | 'complete';

export type UpdateStatus = {
  state: UpdateState;
  downloaded: number;
  total: number;
  transferTotal?: number;
  url: string;
  hash: string;
  error: string;
};

export const EMPTY_UPDATE_STATUS: UpdateStatus = {
  state: 'idle',
  downloaded: 0,
  total: 0,
  url: '',
  hash: '',
  error: '',
};

const UPDATE_STATES: readonly UpdateState[] = ['idle', 'downloading', 'paused', 'failed', 'complete'];

/** 只接受结构完整的原生下载状态，避免损坏的桥接值进入安装判断。 */
export function parseUpdateStatus(value: unknown): UpdateStatus | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const state = UPDATE_STATES.find(item => item === record.state);
  if (!state) return null;
  if (typeof record.downloaded !== 'number' || !Number.isFinite(record.downloaded) || record.downloaded < 0) return null;
  if (typeof record.total !== 'number' || !Number.isFinite(record.total) || record.total < 0) return null;
  if (typeof record.url !== 'string' || typeof record.hash !== 'string' || typeof record.error !== 'string') return null;
  return {
    state,
    downloaded: record.downloaded,
    total: record.total,
    ...(typeof record.transferTotal === 'number' && Number.isFinite(record.transferTotal) && record.transferTotal > 0 ? { transferTotal: record.transferTotal } : {}),
    url: record.url,
    hash: record.hash,
    error: record.error,
  };
}

export interface UpdaterNativeModule {
  start(url: string, hash: string, size: number): Promise<void>;
  startDelta?(url: string, hash: string, size: number, deltaUrl: string, deltaHash: string, deltaSize: number, baseHash: string): Promise<void>;
  installedApkSha256?(): Promise<string>;
  pause(): Promise<void>;
  status(): Promise<unknown>;
  install(hash: string, size: number): Promise<'permission' | 'opened'>;
}

export type NativeModuleMap = {
  ChronoflowTaskBar: TaskBarNativeModule;
  ChronoflowCalendar: CalendarNativeModule;
  ChronoflowWidget: WidgetNativeModule;
  ChronoflowShare: ShareNativeModule;
  ChronoflowUpdater: UpdaterNativeModule;
  ChronoflowVoiceStream: VoiceStreamNativeModule;
};

/** 从 NativeModules 容器中取模块；非对象值（占位 null 等）按不存在处理。 */
export function resolveNativeModule<K extends keyof NativeModuleMap>(
  modules: Readonly<Record<string, unknown>>,
  name: K,
): NativeModuleMap[K] | null {
  const candidate = modules[name];
  return candidate !== null && typeof candidate === 'object' ? candidate as NativeModuleMap[K] : null;
}
