import { Platform } from 'react-native';
import type { WidgetData } from './widgetData';

type WidgetPublisher = {
  publishWidgetData: (data: WidgetData) => Promise<void>;
  clearWidgetData: () => Promise<void>;
};

const noop: WidgetPublisher = {
  async publishWidgetData() {},
  async clearWidgetData() {},
};

// 显式分发，避免 Metro 在存在同名通用文件时优先选中空实现。
const publisher: WidgetPublisher = Platform.OS === 'android'
  ? require('./publishWidgetAndroid') as WidgetPublisher
  : Platform.OS === 'ios'
    ? require('./publishWidgetIos') as WidgetPublisher
    : noop;

export const publishWidgetData = (data: WidgetData) => publisher.publishWidgetData(data);
export const clearWidgetData = () => publisher.clearWidgetData();
