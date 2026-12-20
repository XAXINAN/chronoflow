import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api } from '../../shared/services/api';
import type { TodoItem } from '../../shared/models/api';
import { syncTaskToSystemCalendar } from '../calendar/systemCalendar';
import {
  clearAndroidWidgetPendingActions,
  getAndroidWidgetPendingActions,
} from './androidWidget';

/**
 * 原生组件点勾选时只写本地队列并立即打勾/移除。App 启动或回到前台时
 * 取出队列补发 PATCH，然后刷新数据与快照。
 */
export function useAndroidWidgetInteractions(
  token: string | null,
  accountId: number | null,
  load: (token: string) => Promise<void>,
) {
  useEffect(() => {
    if (!token || accountId == null) return;
    const accessToken = token;
    let cancelled = false;
    let draining = false;

    async function drain() {
      if (cancelled || draining) return;
      draining = true;
      try {
        const ids = await getAndroidWidgetPendingActions();
        if (!ids.length) return;
        for (const id of ids) {
          try {
            const updated = await api<TodoItem>(`/todos/${id}`, accessToken, {
              method: 'PATCH',
              body: JSON.stringify({ completed: true }),
              timeoutMs: 8000,
            });
            await syncTaskToSystemCalendar(updated);
          } catch {
            // 失败也继续处理其他条目；刷新后的服务器数据决定是否重新显示。
          }
        }
        // 先刷新快照，再清本地队列，避免旧快照把待办短暂显示回来。
        await load(accessToken);
        await clearAndroidWidgetPendingActions(ids);
      } catch {
        // 网络或桥接异常：保留 pending 队列，下次前台重试。
      } finally {
        draining = false;
      }
    }

    void drain();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void drain();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [token, accountId, load]);
}
