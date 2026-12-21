import { useEffect, useRef } from 'react';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { clearWidgetData, publishWidgetData } from './publishWidget';
import { buildWidgetData } from './widgetData';

/** 把最新的日程/待办快照推送给桌面组件；账号退出时清空。 */
export function useWidgetSync(events: EventItem[], todos: TodoItem[], accountId: number | null) {
  const previousAccount = useRef<number | null>(null);

  useEffect(() => {
    if (accountId == null) return;
    // 桌面组件只展示标题和待办，不写入令牌；失败不应影响主流程。
    void publishWidgetData(buildWidgetData(events, todos, new Date(), accountId)).catch(() => {});
  }, [events, todos, accountId]);

  useEffect(() => {
    if (previousAccount.current != null && accountId == null) {
      void clearWidgetData().catch(() => {});
    }
    previousAccount.current = accountId;
  }, [accountId]);
}
