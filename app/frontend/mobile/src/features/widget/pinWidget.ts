import { Platform } from 'react-native';

type PinWidget = () => Promise<boolean>;

// 显式分发，避免 Metro 在存在同名通用文件时选错实现。
const pin: PinWidget = Platform.OS === 'android'
  ? require('./pinWidgetAndroid').pinWidget as PinWidget
  : async () => false;

export const pinWidget = pin;
