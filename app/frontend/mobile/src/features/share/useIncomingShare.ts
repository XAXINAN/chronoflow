import { Platform } from 'react-native';
import type { PickedAttachment } from '../../shared/services/attachments';

type IncomingShareHandlers = {
  token: string | null;
  onEvent: (shared: PickedAttachment) => void;
  onTodo: (shared: PickedAttachment) => void;
};

type IncomingShareHook = (handlers: IncomingShareHandlers) => void;

const noop: IncomingShareHook = () => {};

// 显式分发，避免 Metro 在存在同名通用文件时选中空实现。
const usePlatformShare: IncomingShareHook = Platform.OS === 'ios'
  ? require('./useIncomingShareIos').useIosIncomingShare as IncomingShareHook
  : Platform.OS === 'android'
    ? require('./useIncomingShareAndroid').useAndroidIncomingShare as IncomingShareHook
    : noop;

export function useIncomingShare(handlers: IncomingShareHandlers): void {
  usePlatformShare(handlers);
}
