import { getNativeModule, isAndroid } from '../../shared/native/reactNative';
import { parsePendingTaskBarCompletions, parseTaskBarDisplayModes } from '../../shared/native/contracts';
import type { PendingTaskBarCompletion, TaskBarDisplayModes, TaskBarNativeModule } from '../../shared/native/contracts';
import type { TaskBarPayload } from './model';

export type { PendingTaskBarCompletion, TaskBarDisplayModes } from '../../shared/native/contracts';

const native = isAndroid() ? getNativeModule('ChronoflowTaskBar') : null;

export const taskBarNativeAvailable = Boolean(native);

function requireNative(): TaskBarNativeModule {
  if (!native) throw new Error('当前版本暂不支持任务条，请更新应用。');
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
  if (!native) return parseTaskBarDisplayModes(null);
  return parseTaskBarDisplayModes(await native.getDisplayModes());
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

export async function getTaskBarKeepAliveEnabled() {
  return native ? native.getKeepAliveEnabled() : false;
}

export async function setTaskBarKeepAliveEnabled(enabled: boolean) {
  if (!native) return false;
  return native.setKeepAliveEnabled(enabled);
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
  return parsePendingTaskBarCompletions(await native.pendingCompletions());
}

export async function ackTaskBarCompletions(keys: string[]) {
  if (!native) return false;
  return native.ackCompletions(JSON.stringify(keys));
}

export async function taskBarDiagnostics() {
  if (!native) return {};
  return native.diagnostics();
}
