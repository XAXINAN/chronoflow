import { requestAndroidWidgetPin } from './androidWidget';

/** 调起桌面的一键添加组件确认框；launcher 不支持时返回 false。 */
export async function pinWidget(): Promise<boolean> {
  return requestAndroidWidgetPin();
}
