import { useEffect, useRef } from 'react';
import { useShareIntentContext } from 'expo-share-intent';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { PickedAttachment } from '../../shared/services/attachments';

type IncomingShareHandlers = {
  token: string | null;
  onEvent: (shared: PickedAttachment) => void;
  onTodo: (shared: PickedAttachment) => void;
};

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

/**
 * iOS 通过 expo-share-intent 的 Share Extension 接收截屏；文件已复制到
 * App Group 并转成 file:// 路径。用户选择新建日程/待办后再上传。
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
      if (hasShareIntent) resetShareIntent();
      return;
    }
    if (file.size != null && file.size > MAX_IMAGE_BYTES) {
      busy.current = true;
      Alert.alert('截图过大', '单张图片不能超过 15 MB。', [{
        text: '知道了',
        onPress: () => { busy.current = false; resetShareIntent(); },
      }]);
      return;
    }
    const shared: PickedAttachment = {
      uri: file.path,
      name: file.fileName || `screenshot-${Date.now()}.jpg`,
      mimeType: file.mimeType,
      size: file.size ?? 0,
    };
    busy.current = true;
    Alert.alert(
      '收到截图',
      `把「${shared.name}」作为附件添加到？`,
      [
        {
          text: '取消',
          style: 'cancel',
          onPress: () => { busy.current = false; resetShareIntent(); },
        },
        {
          text: '新建待办',
          primary: true,
          onPress: () => {
            busy.current = false;
            resetShareIntent();
            latest.current.onTodo(shared);
          },
        },
        {
          text: '新建日程',
          primary: true,
          onPress: () => {
            busy.current = false;
            resetShareIntent();
            latest.current.onEvent(shared);
          },
        },
      ],
    );
  }, [handlers.token, hasShareIntent, shareIntent, resetShareIntent, Alert]);
}
