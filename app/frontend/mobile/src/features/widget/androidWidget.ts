import { NativeModules } from 'react-native';
import { parseAndroidWidgetPendingActions } from './widgetData';
import type { AndroidWidgetPendingAction } from './widgetData';

type WidgetNativeModule = {
  setSnapshot: (json: string) => Promise<boolean>;
  clear: () => Promise<boolean>;
  getPendingActions: () => Promise<string>;
  clearPendingActions: (ids: number[]) => Promise<boolean>;
  requestPin: () => Promise<boolean>;
};

const native = NativeModules.ChronoflowWidget as WidgetNativeModule | undefined;

export function androidWidgetAvailable(): boolean {
  return native != null;
}

export async function setAndroidWidgetSnapshot(json: string): Promise<void> {
  if (native) await native.setSnapshot(json);
}

export async function clearAndroidWidgetSnapshot(): Promise<void> {
  if (native) await native.clear();
}

export async function getAndroidWidgetPendingActions(): Promise<AndroidWidgetPendingAction[]> {
  if (!native) return [];
  try {
    return parseAndroidWidgetPendingActions(await native.getPendingActions());
  } catch {
    return [];
  }
}

export async function clearAndroidWidgetPendingActions(ids: number[]): Promise<void> {
  if (native) await native.clearPendingActions(ids);
}

export async function requestAndroidWidgetPin(): Promise<boolean> {
  if (!native) return false;
  try {
    return await native.requestPin();
  } catch {
    return false;
  }
}
