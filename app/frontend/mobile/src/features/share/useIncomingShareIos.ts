import { useEffect, useRef } from 'react';
import { useShareIntentContext } from 'expo-share-intent';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppDialog } from '../../shared/components/AppDialog';
import { isShareIntentExpired } from '../../shared/domain/sharedImage';
import type { SharedImage } from '../../shared/domain/sharedImage';

type IncomingShareHandlers = {
  token: string | null;
  onEvent: (shared: SharedImage) => void;
  onTodo: (shared: SharedImage) => void;
};

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const RECEIVED_AT_KEY = 'chronoflow-share-ios-received-at-v1';

async function readReceivedAt(path: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(RECEIVED_AT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const value = (parsed as Record<string, unknown>)[path];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

async function recordReceivedAt(path: string, at: number): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(RECEIVED_AT_KEY);
    let parsed: Record<string, unknown> = {};
    if (raw) {
      const existing: unknown = JSON.parse(raw);
      if (existing && typeof existing === 'object' && !Array.isArray(existing)) parsed = existing as Record<string, unknown>;
    }
    parsed[path] = at;
    await AsyncStorage.setItem(RECEIVED_AT_KEY, JSON.stringify(parsed));
  } catch {
    // 接收时间记录失败不影响取图。
  }
}

/**
 * iOS 通过 expo-share-intent 的 Share Extension 接收截屏；文件已复制到
 * App Group 并转成 file:// 路径。用户选择新建日程/待办后再上传。
 * 记录接收时间并在 JS 侧丢弃 >24 小时未取走的分享。
 */
export function useIosIncomingShare(handlers: IncomingShareHandlers): void {
  const Alert = useAppDialog();
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const busy = useRef(false);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!handlers.token || !hasShareIntent || busy.current) return;
    const file = (shareIntent.files ?? []).find(item =>
      typeof item.path === 'string'
      && item.path.startsWith('file://')
      && typeof item.mimeType === 'string'
      && item.mimeType.startsWith('image/'));
    if (!file) {
      if (hasShareIntent) resetShareIntent(true);
      return;
    }
    void (async () => {
      const now = Date.now();
      const firstSeen = await readReceivedAt(file.path);
      if (firstSeen != null && isShareIntentExpired(firstSeen, now)) {
        // 超过 24 小时：丢弃并清空分享扩展上下文。
        resetShareIntent(true);
        return;
      }
      await recordReceivedAt(file.path, firstSeen ?? now);
      const receivedAt = firstSeen ?? now;
      if (file.size != null && file.size > MAX_IMAGE_BYTES) {
        busy.current = true;
        Alert.alert('截图过大', '单张图片不能超过 15 MB。', [{
          text: '知道了',
          onPress: () => { busy.current = false; resetShareIntent(true); },
        }]);
        return;
      }
      const shared: SharedImage = {
        uri: file.path,
        name: file.fileName || `screenshot-${Date.now()}.jpg`,
        mimeType: file.mimeType,
        size: file.size ?? 0,
        receivedAt,
      };
      busy.current = true;
      Alert.alert(
        '收到截图',
        `把「${shared.name}」识别并添加为？`,
        [
          {
            text: '取消',
            style: 'cancel',
            onPress: () => { busy.current = false; resetShareIntent(true); },
          },
          {
            text: '新建待办',
            primary: true,
            onPress: () => {
              busy.current = false;
              resetShareIntent(true);
              latest.current.onTodo(shared);
            },
          },
          {
            text: '新建日程',
            primary: true,
            onPress: () => {
              busy.current = false;
              resetShareIntent(true);
              latest.current.onEvent(shared);
            },
          },
        ],
      );
    })();
  }, [handlers.token, hasShareIntent, shareIntent, resetShareIntent, Alert]);
}
