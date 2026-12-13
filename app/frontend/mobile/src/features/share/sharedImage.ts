import { NativeModules, Platform } from 'react-native';
import { parseSharedImagePayload } from '../../shared/domain/sharedImage';
import type { SharedImage } from '../../shared/domain/sharedImage';

type ShareNativeModule = {
  consumePending: () => Promise<string | null>;
};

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
