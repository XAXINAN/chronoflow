import { Platform } from 'react-native';

type WidgetInteractionHook = (
  token: string | null,
  accountId: number | null,
  load: (token: string) => Promise<void>,
) => void;

const noop: WidgetInteractionHook = () => {};

// 显式分发，避免 Metro 在存在同名通用文件时选错实现。
const usePlatformInteractions: WidgetInteractionHook = Platform.OS === 'ios'
  ? require('./useWidgetInteractionsIos').useIosWidgetInteractions as WidgetInteractionHook
  : Platform.OS === 'android'
    ? require('./useWidgetInteractionsAndroid').useAndroidWidgetInteractions as WidgetInteractionHook
    : noop;

export function useWidgetInteractions(
  token: string | null,
  accountId: number | null,
  load: (token: string) => Promise<void>,
): void {
  usePlatformInteractions(token, accountId, load);
}
