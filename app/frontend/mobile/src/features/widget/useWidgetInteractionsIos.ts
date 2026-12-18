import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api, ApiError } from '../../shared/services/api';
import { removeSystemCalendarTask } from '../calendar/systemCalendar';
import ChronoWidget from './ChronoWidget.ios';
import { latestPendingSync } from './widgetData';

/**
 * iOS 组件里的勾选只会写入组件持久化 props。App 启动/回到前台时读取
 * getTimeline() 的当前条目，把 pendingSync 补发到服务器，再刷新数据。
 */
export function useIosWidgetInteractions(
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

    async function drain() {
      if (cancelled || draining) return;
      draining = true;
      try {
        const entries = await ChronoWidget.getTimeline();
        if (cancelled) return;
        const allPending = latestPendingSync(entries, new Date());
        const pending = allPending.filter(item => item.accountId === currentAccountId);
        if (!pending.length) return;

        const remaining = new Set(pending.map(item => `${item.accountId}:${item.id}`));
        let changed = false;
        for (const item of pending) {
          if (cancelled) return;
          const key = `${item.accountId}:${item.id}`;
          try {
            await api(`/todos/${item.id}`, accessToken, {
              method: 'PATCH',
              body: JSON.stringify({ completed: true }),
            });
            await removeSystemCalendarTask(item.id);
            remaining.delete(key);
            changed = true;
          } catch (error) {
            // 已被其他设备删除的待办视为已完成；其余错误保留在 pendingSync 下次重试。
            if (error instanceof ApiError && error.status === 404) {
              await removeSystemCalendarTask(item.id);
              remaining.delete(key);
              changed = true;
            }
          }
        }
        if (cancelled || !changed) return;

        const current = entries
          .map(entry => ({ entry, time: new Date(entry.date).getTime() }))
          .filter(item => Number.isFinite(item.time) && item.time <= Date.now())
          .sort((left, right) => right.time - left.time)[0]?.entry;
        const stillPending = allPending.filter(item =>
          item.accountId !== currentAccountId || remaining.has(`${item.accountId}:${item.id}`));
        if (current?.props) {
          ChronoWidget.updateSnapshot({ ...current.props, pendingSync: stillPending });
        }
        await load(accessToken);
      } catch {
        // 网络或服务异常：保留 pendingSync，下次回到前台再试。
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
