import { useEffect } from 'react';
import { AppState } from 'react-native';
import { ApiError } from '../../shared/services/api';
import { completeTodo } from '../../shared/services/todos';
import { syncTaskToSystemCalendar } from '../calendar/systemCalendar';
import {
  clearAndroidWidgetPendingActions,
  getAndroidWidgetPendingActions,
} from './androidWidget';
import { pendingIdsToClear } from './widgetResend';
import type { PendingResendOutcome } from './widgetResend';

/**
 * 原生组件点勾选时只写本地队列并立即打勾/移除。App 启动或回到前台时
 * 取出队列补发 PATCH，然后刷新数据与快照。
 * 只有成功（或服务端 404 已删除）的条目才从队列移除；失败保留重试。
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
        const outcomes: PendingResendOutcome[] = [];
        for (const id of ids) {
          if (cancelled) return;
          try {
            const updated = await completeTodo(accessToken, id, 8000);
            await syncTaskToSystemCalendar(updated);
            outcomes.push({ id, ok: true });
          } catch (error) {
            // 404 表示已被其他设备删除，视为已处理；其余失败保留队列下次重试。
            outcomes.push({ id, ok: false, notFound: error instanceof ApiError && error.status === 404 });
          }
        }
        if (cancelled) return;
        // 先刷新快照，再只清成功（或 404）的 id，失败项留在队列重试。
        await load(accessToken);
        const cleared = pendingIdsToClear(outcomes);
        if (cleared.length) await clearAndroidWidgetPendingActions(cleared);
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
