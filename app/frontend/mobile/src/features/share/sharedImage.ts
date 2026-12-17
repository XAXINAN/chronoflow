import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { parseSharedImagePayload } from '../../shared/domain/sharedImage';
import type { SharedImage } from '../../shared/domain/sharedImage';

type ShareNativeModule = {
  consumePending: () => Promise<string | null>;
};

const SHARE_READY_EVENT = 'ChronoflowShareReady';

const native = NativeModules.ChronoflowShare as ShareNativeModule | undefined;

/** 取走系统分享进来的截图；Android 之外或原生模块缺失时返回 null。 */
export async function consumeSharedImage(): Promise<SharedImage | null> {
  if (Platform.OS !== 'android' || !native) return null;
  try {
    return parseSharedImagePayload(await native.consumePending());
  } catch {
    return null;
  }
}

/** 主界面已运行时再次收到系统分享，由原生广播即时通知，无需等待回前台。 */
export function subscribeSharedImageReady(listener: () => void): () => void {
  if (Platform.OS !== 'android' || !native) return () => undefined;
  const subscription = DeviceEventEmitter.addListener(SHARE_READY_EVENT, listener);
  return () => subscription.remove();
}
