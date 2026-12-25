import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { DialogApi } from '../../shared/components/AppDialog';
import type { EventItem, TodoItem } from '../../shared/models/api';
import {
  clearSystemCalendarEvents,
  reconcileSystemCalendar,
  requestSystemCalendarPermission,
  setSystemCalendarAccount,
  setSystemCalendarEnabled,
  systemCalendarAvailable,
  systemCalendarEnabled,
} from './systemCalendar';

export type SystemCalendarController = {
  available: boolean;
  enabled: boolean;
  busy: boolean;
  addSelected: (events: EventItem[], todos: TodoItem[], dialog?: DialogApi) => Promise<boolean>;
};

/**
 * 系统日历同步的界面状态（专用本地日历「时纪流」模式）。
 *
 * 开关保存在本机；开启时申请日历权限并对账时间窗内的个人日程，关闭或退出登录、
 * 切换账号时删除专用日历。单次最多 800 条，超出截断并提示。
 */
export function useSystemCalendar(
  events: EventItem[],
  todos: TodoItem[],
  accountId: number | null,
): SystemCalendarController {
  const Alert = useAppDialog();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const lastAutoAccount = useRef<string | null>(null);
  const previousAccount = useRef<number | null>(null);
  const toggling = useRef(false);
  const available = systemCalendarAvailable();

  useEffect(() => {
    setSystemCalendarAccount(accountId);
    return () => setSystemCalendarAccount(null);
  }, [accountId]);

  // 退出或切换账号时删除上一个账号写入的专用日历。
  useEffect(() => {
    if (previousAccount.current != null && previousAccount.current !== accountId) {
      void clearSystemCalendarEvents().catch(() => {});
    }
    previousAccount.current = accountId;
  }, [accountId]);

  useEffect(() => {
    let active = true;
    systemCalendarEnabled()
      .then(value => { if (active) setEnabled(value); })
      .catch(() => {})
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  // 登录后 / 切换账号后恢复：之前已开启过同步时，把新会话的数据重新对账一次。
  useEffect(() => {
    if (accountId == null) { lastAutoAccount.current = null; return; }
    if (!ready || !enabled || !available) return;
    const key = String(accountId);
    if (lastAutoAccount.current === key) return;
    lastAutoAccount.current = key;
    void reconcileSystemCalendar(events).then(result => {
      if (result.truncated) {
        Alert.alert('同步已截断', `单次最多同步 800 条，已同步 ${result.exported} 条，其余未写入系统日历。`);
      }
    }).catch(() => {
      // 允许后续数据刷新重试。
      if (lastAutoAccount.current === key) lastAutoAccount.current = null;
    });
  }, [ready, enabled, accountId, available, events]);

  useEffect(() => {
    if (!enabled) {
      lastAutoAccount.current = null;
    }
  }, [enabled]);

  const addSelected = useCallback(async (_events: EventItem[], _todos: TodoItem[], override?: DialogApi): Promise<boolean> => {
    const dialog = override ?? Alert;
    if (toggling.current || accountId == null || !available) return false;
    toggling.current = true;
    setBusy(true);
    try {
      if (!(await requestSystemCalendarPermission())) {
        dialog.alert('需要日历权限', '请在系统设置中允许访问日历。', [
          { text: '取消', style: 'cancel' },
          { text: '打开系统设置', onPress: () => { void Linking.openSettings().catch(() => {}); } },
        ]);
        return false;
      }
      await setSystemCalendarEnabled(true);
      setEnabled(true);
      lastAutoAccount.current = String(accountId);
      const result = await reconcileSystemCalendar(events);
      if (result.truncated) {
        dialog.alert('已同步到系统日历', `单次最多同步 800 条，已同步 ${result.exported} 条，其余未写入。`);
      } else {
        dialog.alert('已同步到系统日历');
      }
      return true;
    } catch (error) {
      dialog.alert('同步失败', error instanceof Error ? error.message : '请稍后重试');
      return false;
    } finally {
      toggling.current = false;
      setBusy(false);
    }
  }, [Alert, accountId, available, events]);

  return { available, enabled, busy, addSelected };
}
