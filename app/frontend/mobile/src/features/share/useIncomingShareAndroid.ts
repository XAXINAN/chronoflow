import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { SharedImage } from '../../shared/domain/sharedImage';
import { consumeSharedImage, subscribeSharedImageReady } from './sharedImage';

type IncomingShareHandlers = {
  token: string | null;
  onEvent: (shared: SharedImage) => void;
  onTodo: (shared: SharedImage) => void;
};

/**
 * 系统截屏/相册分享到「时纪流」后，App 启动或回到前台时取走图片，
 * 让用户选择新建日程还是待办；图片作为附件上传。
 */
export function useAndroidIncomingShare(handlers: IncomingShareHandlers): void {
  const Alert = useAppDialog();
  const busy = useRef(false);
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    if (!handlers.token) return;
    let cancelled = false;

    async function check() {
      if (busy.current || cancelled) return;
      const shared = await consumeSharedImage();
      if (!shared || cancelled) return;
      busy.current = true;
      Alert.alert(
        '收到截图',
        `把「${shared.name}」识别并添加为？`,
        [
          {
            text: '取消',
            style: 'cancel',
            onPress: () => { busy.current = false; },
          },
          {
            text: '新建待办',
            primary: true,
            onPress: () => {
              busy.current = false;
              latest.current.onTodo(shared);
            },
          },
          {
            text: '新建日程',
            primary: true,
            onPress: () => {
              busy.current = false;
              latest.current.onEvent(shared);
            },
          },
        ],
      );
    }

    void check();
    const shareSubscription = subscribeSharedImageReady(() => { void check(); });
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void check();
    });
    return () => {
      cancelled = true;
      shareSubscription();
      subscription.remove();
    };
  }, [handlers.token, Alert]);
}
