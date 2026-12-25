import { useEffect, useRef } from 'react';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { clearWidgetData, publishWidgetData } from './publishWidget';
import { buildWidgetData } from './widgetData';

/** 把最新的日程/待办快照推送给桌面组件；账号变化（退出/切换）时清空。 */
export function useWidgetSync(events: EventItem[], todos: TodoItem[], accountId: number | null) {
  const previousAccount = useRef<number | null>(null);

  // 账号变化（含 null→登录、A→B、退出）时清空上一账号的快照与待同步队列，
  // 防止旧快照/待办队列跨账号残留。声明在发布之前，确保同一次提交先清后写。
  useEffect(() => {
    if (previousAccount.current !== accountId) {
      void clearWidgetData().catch(() => {});
    }
    previousAccount.current = accountId;
  }, [accountId]);

  useEffect(() => {
    if (accountId == null) return;
    // 桌面组件只展示标题和待办，不写入令牌；失败不应影响主流程。
    void publishWidgetData(buildWidgetData(events, todos, new Date(), accountId)).catch(() => {});
  }, [events, todos, accountId]);
}
