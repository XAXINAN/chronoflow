import { getNativeModule, isAndroid, subscribeNativeEvent } from '../../shared/native/reactNative';
import { SHARE_READY_EVENT } from '../../shared/native/contracts';
import type { ShareNativeModule } from '../../shared/native/contracts';
import { parseSharedImagePayload } from '../../shared/domain/sharedImage';
import type { SharedImage } from '../../shared/domain/sharedImage';

const native = getNativeModule('ChronoflowShare');

/** 取走系统分享进来的截图；Android 之外或原生模块缺失时返回 null。 */
export async function consumeSharedImage(): Promise<SharedImage | null> {
  if (!isAndroid() || !native) return null;
  try {
    return parseSharedImagePayload(await native.consumePending());
  } catch {
    return null;
  }
}

/** 主界面已运行时再次收到系统分享，由原生广播即时通知，无需等待回前台。 */
export function subscribeSharedImageReady(listener: () => void): () => void {
  if (!isAndroid() || !native) return () => undefined;
  return subscribeNativeEvent(SHARE_READY_EVENT, listener);
}
