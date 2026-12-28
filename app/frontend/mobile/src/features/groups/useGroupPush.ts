import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import {
  configureGroupPushNotifications,
  ensureGroupPushChannel,
  ensureGroupPushRegistered,
  unregisterGroupPushDevice,
} from './groupPushService';

type Options = {
  token: string | null;
  accountId: number | null | undefined;
};

/** 登录后静默同步推送设备令牌；权限未授予时不主动弹窗，用户开启群推送时再请求。 */
export function useGroupPush({ token, accountId }: Options) {
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const unregisterRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    configureGroupPushNotifications();
    if (Platform.OS === 'android') void ensureGroupPushChannel().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!token || accountId == null) return;
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;

    const syncDevice = () => {
      const currentToken = tokenRef.current;
      if (!currentToken) return;
      void ensureGroupPushRegistered(currentToken).catch(() => undefined);
    };
    syncDevice();

    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') syncDevice();
    });
    const tokenSubscription = Notifications.addPushTokenListener(deviceToken => {
      const currentToken = tokenRef.current;
      if (!currentToken) return;
      void ensureGroupPushRegistered(currentToken, {
        force: true,
        devicePushToken: deviceToken,
      }).catch(() => undefined);
    });
    return () => {
      appStateSubscription.remove();
      tokenSubscription.remove();
    };
  }, [token, accountId]);

  unregisterRef.current = async () => {
    const currentToken = tokenRef.current;
    if (currentToken) await unregisterGroupPushDevice(currentToken);
  };

  return { unregisterRef };
}
