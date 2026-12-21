import { getNativeModule, isAndroid } from '../../shared/native/reactNative';
import { parseWidgetPendingActions } from '../../shared/native/contracts';
import type { WidgetNativeModule } from '../../shared/native/contracts';

const native = isAndroid() ? getNativeModule('ChronoflowWidget') : null;

export function androidWidgetAvailable(): boolean {
  return native != null;
}

export async function setAndroidWidgetSnapshot(json: string): Promise<void> {
  if (native) await native.setSnapshot(json);
}

export async function clearAndroidWidgetSnapshot(): Promise<void> {
  if (native) await native.clear();
}

export async function getAndroidWidgetPendingActions(): Promise<number[]> {
  if (!native) return [];
  return parseWidgetPendingActions(await native.getPendingActions());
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
