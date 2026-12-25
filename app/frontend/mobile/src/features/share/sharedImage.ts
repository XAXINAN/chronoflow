import { getNativeModule, isAndroid, subscribeNativeEvent } from '../../shared/native/reactNative';
import { SHARE_READY_EVENT } from '../../shared/native/contracts';
import type { ShareNativeModule } from '../../shared/native/contracts';
import { parseSharedImagePayload } from '../../shared/domain/sharedImage';
import type { SharedImage } from '../../shared/domain/sharedImage';

const native = getNativeModule('ChronoflowShare');

/** iOS 分享扩展上下文的 native 清空 key（与 useIncomingShareIos 共用缓存 key）。 */
const IOS_RECEIVED_AT_KEY = 'chronoflow-share-ios-received-at-v1';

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

/**
 * 清空待处理的分享记录（退出登录/切换账号时调用，防止上一账号图片带入下一账号）。
 * - Android：`consumePending()` 无论结果如何都会先清空原生 ShareStore；
 * - iOS：清空分享扩展上下文并删除 JS 侧记录的接收时间缓存。
 */
export async function clearSharedImage(): Promise<void> {
  if (isAndroid()) {
    if (!native) return;
    try {
      await native.consumePending();
    } catch {
      // 原生侧 consume 失败时队列通常已清空，忽略。
    }
    return;
  }
  try {
    const { ShareIntentModule, getShareExtensionKey } = await import('expo-share-intent');
    if (ShareIntentModule) {
      await ShareIntentModule.clearShareIntent(getShareExtensionKey());
    }
  } catch {
    // 分享扩展不可用时忽略。
  }
  try {
    const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
    await AsyncStorage.removeItem(IOS_RECEIVED_AT_KEY);
  } catch {
    // 缓存清理失败不影响会话清理。
  }
}
