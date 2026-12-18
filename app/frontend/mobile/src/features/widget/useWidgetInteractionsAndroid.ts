import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api, ApiError } from '../../shared/services/api';
import { removeSystemCalendarTask } from '../calendar/systemCalendar';
import {
  clearAndroidWidgetPendingActions,
  getAndroidWidgetPendingActions,
} from './androidWidget';
import { pendingActionsForAccount } from './widgetData';

/** 补发失败时在前台按退避间隔重试，避免只能等下一次前后台切换。 */
const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 60_000];

/**
 * 原生组件点勾选时只写本地队列并立即打勾/移除。App 启动或回到前台时
 * 取出当前账号的队列补发 PATCH，然后刷新数据与快照；失败项保留并按退避重试。
 */
export function useAndroidWidgetInteractions(
  token: string | null,
  accountId: number | null,
  load: (token: string) => Promise<void>,
) {
  useEffect(() => {
    if (!token || accountId == null) return;
    const accessToken = token;
    const currentAccountId = accountId;
    let cancelled = false;
    let draining = false;
    let retryAttempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    function clearRetry() {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    }

    function scheduleRetry() {
      if (cancelled || retryTimer || AppState.currentState !== 'active') return;
      const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
      retryAttempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void drain();
      }, delay);
    }

    async function drain() {
      if (cancelled || draining) return;
      draining = true;
      let needsRetry = false;
      try {
        const actions = await getAndroidWidgetPendingActions();
        if (cancelled) return;
        const pending = pendingActionsForAccount(actions, currentAccountId);
        if (!pending.length) {
          retryAttempt = 0;
          return;
        }
        const doneIds: number[] = [];
        for (const action of pending) {
          if (cancelled) return;
          try {
            await api(`/todos/${action.id}`, accessToken, {
              method: 'PATCH',
              body: JSON.stringify({ completed: true }),
              timeoutMs: 8000,
            });
            await removeSystemCalendarTask(action.id);
            doneIds.push(action.id);
          } catch (error) {
            // 已被其他设备删除的待办视为已完成；其余失败保留队列稍后重试。
            if (error instanceof ApiError && error.status === 404) {
              await removeSystemCalendarTask(action.id);
              doneIds.push(action.id);
            } else {
              needsRetry = true;
            }
          }
        }
        if (doneIds.length && !cancelled) {
          // 先刷新快照，再清掉已成功的条目，避免旧快照把待办短暂显示回来或丢失失败项。
          await load(accessToken);
          if (cancelled) return;
          await clearAndroidWidgetPendingActions(doneIds);
        }
        if (needsRetry) {
          scheduleRetry();
        } else {
          retryAttempt = 0;
        }
      } catch {
        // 网络或桥接异常：保留 pending 队列，回到前台或退避重试。
        scheduleRetry();
      } finally {
        draining = false;
      }
    }

    void drain();
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        clearRetry();
        return;
      }
      retryAttempt = 0;
      clearRetry();
      void drain();
    });
    return () => {
      cancelled = true;
      clearRetry();
      subscription.remove();
    };
  }, [token, accountId, load]);
}
