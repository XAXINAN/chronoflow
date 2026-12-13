import { clearAndroidWidgetSnapshot, setAndroidWidgetSnapshot } from './androidWidget';
import type { WidgetData } from './widgetData';

export async function publishWidgetData(data: WidgetData): Promise<void> {
  await setAndroidWidgetSnapshot(JSON.stringify(data));
}

export async function clearWidgetData(): Promise<void> {
  await clearAndroidWidgetSnapshot();
}
