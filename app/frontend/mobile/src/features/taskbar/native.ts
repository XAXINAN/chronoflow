import { NativeModules, Platform } from 'react-native';
import type { TaskBarPayload } from './model';

export type PendingTaskBarCompletion = {
  key: string;
  kind: 'event' | 'todo';
  source: 'personal' | 'organization';
  id: number;
};

type NativeTaskBar = {
  update(payloadJson: string): Promise<boolean>;
  clear(): Promise<boolean>;
  canDrawOverlays(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  hasUsageAccess(): Promise<boolean>;
  requestUsageAccess(): Promise<boolean>;
  startOverlay(): Promise<boolean>;
  stopOverlay(): Promise<boolean>;
  isOverlayRunning(): Promise<boolean>;
  consumeUserStopped(): Promise<boolean>;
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

export async function startTaskBarOverlay() {
  return native ? native.startOverlay() : false;
}

export async function stopTaskBarOverlay() {
  if (!native) return false;
  return native.stopOverlay();
}

export async function isTaskBarOverlayRunning() {
  return native ? native.isOverlayRunning() : false;
}

export async function consumeTaskBarUserStopped() {
  return native ? native.consumeUserStopped() : false;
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
