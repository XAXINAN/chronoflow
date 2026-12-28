import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { GROUP_PUSH_DEVICE_KEY } from '../../shared/services/storageKeys';
import {
  GROUP_PUSH_CHANNEL_ID,
  GROUP_PUSH_PROJECT_ID,
  groupPushPlatform,
} from './groupPush';
import type { GroupPushPlatform } from './groupPush';
import {
  registerGroupPushDevice as registerPushDeviceApi,
  unregisterGroupPushDevice as unregisterPushDeviceApi,
} from './groupService';

type StoredPushDevice = {
  device_token: string;
  platform: GroupPushPlatform;
};

export type GroupPushRegistrationResult =
  | { ok: true; deviceToken: string }
  | {
      ok: false;
      reason: 'unsupported' | 'not_signed_in' | 'permission_required' | 'permission_denied' | 'token_failed' | 'register_failed';
      message: string;
    };

type RegisterOptions = {
  requestPermission?: boolean;
  force?: boolean;
  devicePushToken?: Notifications.DevicePushToken;
};

let notificationHandlerConfigured = false;
let activeDevice: StoredPushDevice | null = null;
let lastRegisteredKey = '';
let pendingRegistration: { key: string; promise: Promise<GroupPushRegistrationResult> } | null = null;

function notificationPermissionGranted(permission: Notifications.NotificationPermissionsStatus): boolean {
  if (permission.granted) return true;
  const iosStatus = permission.ios?.status;
  return iosStatus === Notifications.IosAuthorizationStatus.PROVISIONAL
    || iosStatus === Notifications.IosAuthorizationStatus.EPHEMERAL;
}

function registrationErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (/firebase|google-services|fcm/i.test(message)) {
    return '当前版本暂不支持系统推送，请更新应用后重试。';
  }
  return '系统推送服务暂时不可用，请检查网络后重试。';
}

function parseExpoPushToken(value: string | null | undefined): string | null {
  const token = (value || '').trim();
  return /^Expo(?:nent)?PushToken\[[A-Za-z0-9._~-]{8,200}]$/.test(token) ? token : null;
}

async function storedDevice(): Promise<StoredPushDevice | null> {
  if (activeDevice) return activeDevice;
  try {
    const raw = await AsyncStorage.getItem(GROUP_PUSH_DEVICE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPushDevice>;
    const platform = groupPushPlatform(parsed.platform);
    const token = parseExpoPushToken(parsed.device_token);
    if (!platform || !token) return null;
    activeDevice = { device_token: token, platform };
    return activeDevice;
  } catch {
    return null;
  }
}

async function rememberDevice(device: StoredPushDevice): Promise<void> {
  activeDevice = device;
  await AsyncStorage.setItem(GROUP_PUSH_DEVICE_KEY, JSON.stringify(device)).catch(() => undefined);
}

async function forgetDevice(): Promise<void> {
  activeDevice = null;
  lastRegisteredKey = '';
  await AsyncStorage.removeItem(GROUP_PUSH_DEVICE_KEY).catch(() => undefined);
}

/** 应用启动时注册一次前台通知展示策略；群组与本地日程提醒都在前台正常显示。 */
export function configureGroupPushNotifications(): void {
  if (notificationHandlerConfigured) return;
  notificationHandlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureGroupPushChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(GROUP_PUSH_CHANNEL_ID, {
    name: '群组提醒',
    description: '群日程、待办、公告和群管理通知',
    importance: Notifications.AndroidImportance.HIGH,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 250, 200, 250],
    enableLights: true,
    lightColor: '#2F9E8F',
    showBadge: true,
  });
}

export async function ensureGroupPushRegistered(
  serverToken: string | null | undefined,
  options: RegisterOptions = {},
): Promise<GroupPushRegistrationResult> {
  if (!serverToken) {
    return { ok: false, reason: 'not_signed_in', message: '登录后才能开启系统推送。' };
  }
  const platform = groupPushPlatform(Platform.OS);
  if (!platform) {
    return { ok: false, reason: 'unsupported', message: '当前设备不支持系统推送。' };
  }

  configureGroupPushNotifications();
  await ensureGroupPushChannel().catch(() => undefined);

  let permission = await Notifications.getPermissionsAsync();
  if (!notificationPermissionGranted(permission)) {
    if (!options.requestPermission) {
      return { ok: false, reason: 'permission_required', message: '需要先允许系统通知权限。' };
    }
    permission = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    if (!notificationPermissionGranted(permission)) {
      return { ok: false, reason: 'permission_denied', message: '系统通知权限未开启，请到系统设置中允许时纪流发送通知。' };
    }
  }

  let expoToken: string;
  try {
    const result = await Notifications.getExpoPushTokenAsync({
      projectId: GROUP_PUSH_PROJECT_ID,
      ...(options.devicePushToken ? { devicePushToken: options.devicePushToken } : {}),
    });
    const parsed = parseExpoPushToken(result.data);
    if (!parsed) {
      return { ok: false, reason: 'token_failed', message: registrationErrorMessage(null) };
    }
    expoToken = parsed;
  } catch (error) {
    return { ok: false, reason: 'token_failed', message: registrationErrorMessage(error) };
  }

  const key = `${serverToken}\n${platform}\n${expoToken}`;
  if (!options.force && lastRegisteredKey === key) return { ok: true, deviceToken: expoToken };
  if (pendingRegistration?.key === key) return pendingRegistration.promise;

  const promise = (async (): Promise<GroupPushRegistrationResult> => {
    try {
      await registerPushDeviceApi(serverToken, expoToken, platform);
      await rememberDevice({ device_token: expoToken, platform });
      lastRegisteredKey = key;
      return { ok: true, deviceToken: expoToken };
    } catch {
      return { ok: false, reason: 'register_failed', message: '系统推送注册失败，请检查网络后重试。' };
    } finally {
      if (pendingRegistration?.key === key) pendingRegistration = null;
    }
  })();
  pendingRegistration = { key, promise };
  return promise;
}

export async function unregisterGroupPushDevice(serverToken: string | null | undefined): Promise<void> {
  if (!serverToken) return;
  let device = await storedDevice();
  if (!device) {
    try {
      const permission = await Notifications.getPermissionsAsync();
      if (notificationPermissionGranted(permission)) {
        const token = parseExpoPushToken((await Notifications.getExpoPushTokenAsync({ projectId: GROUP_PUSH_PROJECT_ID })).data);
        const platform = groupPushPlatform(Platform.OS);
        if (token && platform) device = { device_token: token, platform };
      }
    } catch {
      device = null;
    }
  }
  if (!device) return;
  await unregisterPushDeviceApi(serverToken, device.device_token, device.platform).catch(() => undefined);
  await forgetDevice();
}
