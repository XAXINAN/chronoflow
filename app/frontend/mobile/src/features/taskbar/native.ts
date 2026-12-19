import { NativeModules, Platform } from 'react-native';
import type { TaskBarPayload } from './model';

export type PendingTaskBarCompletion = {
  key: string;
  kind: 'event' | 'todo';
  source: 'personal' | 'organization';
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

type NativeTaskBar = {
  update(payloadJson: string): Promise<boolean>;
  clear(): Promise<boolean>;
  canDrawOverlays(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  hasUsageAccess(): Promise<boolean>;
  requestUsageAccess(): Promise<boolean>;
  isIgnoringBatteryOptimizations(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  openBackgroundSettings(): Promise<boolean>;
  getDisplayModes(): Promise<TaskBarDisplayModes>;
  setDisplayModes(desktopEnabled: boolean, statusEnabled: boolean, userInitiated: boolean): Promise<boolean>;
  startOverlay(userInitiated: boolean): Promise<boolean>;
  stopOverlay(): Promise<boolean>;
  isOverlayRunning(): Promise<boolean>;
  isUserStopped(): Promise<boolean>;
  getLockScreenPrivacy(): Promise<boolean>;
  setLockScreenPrivacy(hideTitles: boolean): Promise<boolean>;
  pendingCompletions(): Promise<string>;
  ackCompletions(keysJson: string): Promise<boolean>;
  diagnostics(): Promise<Record<string, unknown>>;
};

const native = Platform.OS === 'android'
  ? (NativeModules.ChronoflowTaskBar as NativeTaskBar | undefined)
  : undefined;

export const taskBarNativeAvailable = Boolean(native);

function requireNative(): NativeTaskBar {
  if (!native) throw new Error('当前安装包还没有包含任务条原生模块，请安装最新 Android 开发包。');
  return native;
}

export async function updateTaskBar(payload: TaskBarPayload) {
  return requireNative().update(JSON.stringify(payload));
}

export async function clearTaskBar() {
  if (!native) return false;
  return native.clear();
}

export async function canDrawTaskBarOverlay() {
  return native ? native.canDrawOverlays() : false;
}

export async function requestTaskBarOverlayPermission() {
  return native ? native.requestOverlayPermission() : false;
}

export async function hasTaskBarUsageAccess() {
  return native ? native.hasUsageAccess() : false;
}

export async function requestTaskBarUsageAccess() {
  return native ? native.requestUsageAccess() : false;
}

export async function isTaskBarIgnoringBatteryOptimizations() {
  return native ? native.isIgnoringBatteryOptimizations() : false;
}

export async function requestTaskBarIgnoreBatteryOptimizations() {
  return native ? native.requestIgnoreBatteryOptimizations() : false;
}

export async function openTaskBarBackgroundSettings() {
  return native ? native.openBackgroundSettings() : false;
}

export async function getTaskBarDisplayModes(): Promise<TaskBarDisplayModes> {
  if (!native) {
    return {
      desktopEnabled: false,
      statusEnabled: false,
      configured: false,
      userStopped: false,
      running: false,
      overlayPermission: false,
    };
  }
  return native.getDisplayModes();
}

export async function setTaskBarDisplayModes(desktopEnabled: boolean, statusEnabled: boolean, userInitiated = true) {
  if (!native) return false;
  return native.setDisplayModes(desktopEnabled, statusEnabled, userInitiated);
}

export async function startTaskBarOverlay(userInitiated = false) {
  return native ? native.startOverlay(userInitiated) : false;
}

export async function stopTaskBarOverlay() {
  if (!native) return false;
  return native.stopOverlay();
}

export async function isTaskBarOverlayRunning() {
  return native ? native.isOverlayRunning() : false;
}

export async function isTaskBarUserStopped() {
  return native ? native.isUserStopped() : false;
}

export async function getTaskBarLockScreenPrivacy() {
  return native ? native.getLockScreenPrivacy() : false;
}

export async function setTaskBarLockScreenPrivacy(hideTitles: boolean) {
  if (!native) return false;
  return native.setLockScreenPrivacy(hideTitles);
}

export async function readPendingTaskBarCompletions(): Promise<PendingTaskBarCompletion[]> {
  if (!native) return [];
  const raw = await native.pendingCompletions();
  try {
    const parsed: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is PendingTaskBarCompletion => {
      if (!value || typeof value !== 'object') return false;
      const item = value as Record<string, unknown>;
      return typeof item.key === 'string'
        && (item.kind === 'event' || item.kind === 'todo')
        && (item.source === 'personal' || item.source === 'organization')
        && Number.isSafeInteger(item.id)
        && Number(item.id) > 0;
    });
  } catch {
    return [];
  }
}

export async function ackTaskBarCompletions(keys: string[]) {
  if (!native) return false;
  return native.ackCompletions(JSON.stringify(keys));
}

export async function taskBarDiagnostics() {
  if (!native) return {};
  return native.diagnostics();
}
