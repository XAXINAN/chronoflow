import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { DialogApi } from '../../shared/components/AppDialog';
import type { EventItem, TodoItem } from '../../shared/models/api';
import {
  addSystemCalendarSelection,
  backfillSystemCalendar,
  clearSystemCalendarEvents,
  requestSystemCalendarPermission,
  setSystemCalendarAccount,
  setSystemCalendarEnabled,
  systemCalendarDiagnostics,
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
 * 系统日历同步的界面状态（旧版原生 CalendarSyncModule 模式）。
 *
 * 开关保存在本机；开启时申请日历权限并回填时间窗内的日程与待办，
 * 新建/修改/删除由各业务入口直接写入原生模块；关闭或退出登录时移除由时纪流写入的条目。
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
  const adding = useRef(false);
  const available = systemCalendarAvailable();

  useEffect(() => {
    setSystemCalendarAccount(accountId);
    return () => setSystemCalendarAccount(null);
  }, [accountId]);

  // 退出或切换账号时移除上一个账号写入系统日历的条目。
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

  // 登录后 / 切换账号后恢复：之前已开启过同步时，把新会话的数据重新回填一次。
  useEffect(() => {
    if (accountId == null) { lastAutoAccount.current = null; return; }
    if (!ready || !enabled || !available) return;
    const key = String(accountId);
    if (lastAutoAccount.current === key) return;
    lastAutoAccount.current = key;
    void backfillSystemCalendar(events, todos).catch(() => {
      // Allow a later data refresh to retry failed migration or backfill.
      if (lastAutoAccount.current === key) lastAutoAccount.current = null;
    });
  }, [ready, enabled, accountId, available, events, todos]);

  useEffect(() => {
    if (!enabled) {
      lastAutoAccount.current = null;
    }
  }, [enabled]);

  const addSelected = useCallback(async (selectedEvents: EventItem[], selectedTodos: TodoItem[], override?: DialogApi): Promise<boolean> => {
    const dialog = override ?? Alert;
    if (adding.current || accountId == null || !available) return false;
    if (!selectedEvents.length && !selectedTodos.length) { dialog.alert('请选择日程或待办'); return false; }
    adding.current = true;
    setBusy(true);
    try {
      if (!(await requestSystemCalendarPermission())) {
        dialog.alert('需要日历权限', '请在系统设置中允许访问日历。', [
          { text: '取消', style: 'cancel' },
          { text: '打开系统设置', onPress: () => { void Linking.openSettings().catch(() => {}); } },
        ]);
        return false;
      }
      const diagnostics = await systemCalendarDiagnostics();
      if (!diagnostics?.writeGranted) throw new Error('没有获得系统日历权限');
      if (!diagnostics.calendarId || diagnostics.calendarId <= 0) throw new Error('手机里没有可写入的日历账户');
      await addSystemCalendarSelection(accountId, { events: selectedEvents.map(item => item.id), todos: selectedTodos.map(item => item.id) });
      await setSystemCalendarEnabled(true);
      setEnabled(true);
      lastAutoAccount.current = String(accountId);
      const result = await backfillSystemCalendar(selectedEvents, selectedTodos);
      if (result.failed) {
        dialog.alert('部分内容未能添加', `已添加 ${result.exported} 项，${result.failed} 项添加失败，请重试。`);
        return false;
      }
      dialog.alert('已添加到系统日历');
      return true;
    } catch (error) {
      dialog.alert('添加失败', error instanceof Error ? error.message : '请稍后重试');
      return false;
    } finally {
      adding.current = false;
      setBusy(false);
    }
  }, [Alert, accountId, available]);

  return { available, enabled, busy, addSelected };
}
