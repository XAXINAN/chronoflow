import ChronoWidget from './ChronoWidget.ios';
import {
  emptyWidgetData,
  latestPendingSync,
  mergePendingSync,
} from './widgetData';
import type { WidgetData } from './widgetData';

/**
 * iOS 发布前把组件里尚未同步的勾选合并回来，避免 App 刷新数据时覆盖
 * 用户刚在桌面点下的操作。
 */
export async function publishWidgetData(data: WidgetData): Promise<void> {
  let pending = data.pendingSync;
  try {
    const timeline = await ChronoWidget.getTimeline();
    pending = mergePendingSync(latestPendingSync(timeline, new Date()), pending);
  } catch {
    // 组件尚未添加或读取失败：保留本次快照即可。
  }
  // 组件里已经点选、但尚未同步成功的待办继续隐藏，避免 App 刷新把勾选项送回桌面。
  const pendingIds = new Set(
    data.accountId == null
      ? pending.map(item => item.id)
      : pending.filter(item => item.accountId === data.accountId).map(item => item.id),
  );
  const todos = pendingIds.size
    ? data.todos.filter(todo => !pendingIds.has(todo.id))
    : data.todos;
  ChronoWidget.updateSnapshot({ ...data, todos, pendingSync: pending });
}

export async function clearWidgetData(): Promise<void> {
  ChronoWidget.updateSnapshot(emptyWidgetData());
}
