import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { EventItem, TodoItem } from '../../shared/models/api';
import {
  clearSystemCalendarEvents,
  requestSystemCalendarPermission,
  setSystemCalendarEnabled,
  syncSystemCalendar,
  systemCalendarAvailable,
  systemCalendarEnabled,
} from './systemCalendar';

export type SystemCalendarController = {
  available: boolean;
  enabled: boolean;
  busy: boolean;
  toggle: () => Promise<void>;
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
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const available = systemCalendarAvailable();

  useEffect(() => {
    let active = true;
    systemCalendarEnabled()
      .then(value => { if (active) setEnabled(value); })
      .catch(() => {})
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  // 登录后恢复、前台刷新、其他设备修改以及组件/任务条勾选完成都会更新 events/todos：
  // 这里做一次短防抖的增量对账，删除过期条目并跳过未变化的内容。
  useEffect(() => {
    if (!ready || !enabled || accountId == null || !available) return;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null;
      void syncSystemCalendar(events, todos).catch(() => {
        // 后台对账失败不打断主流程；后续保存或下次回到前台仍会重试。
      });
    }, 400);
    return () => {
      if (syncTimer.current) {
        clearTimeout(syncTimer.current);
        syncTimer.current = null;
      }
    };
  }, [ready, enabled, accountId, available, events, todos]);

  const toggle = useCallback(async () => {
    if (busy) return;
    if (!enabled) {
      if (!available) {
        Alert.alert('当前版本不支持同步到系统日历', '请在 Android 手机上安装带系统日历能力的版本后重试。');
        return;
      }
      setBusy(true);
      try {
        const granted = await requestSystemCalendarPermission();
        if (!granted) {
          Alert.alert(
            '需要日历权限',
            '开启同步需要允许时纪流访问系统日历。你可以在系统设置中授予权限后再试。',
            [
              { text: '取消', style: 'cancel' },
              { text: '打开系统设置', onPress: () => { void Linking.openSettings().catch(() => {}); } },
            ],
          );
          return;
        }
        await setSystemCalendarEnabled(true);
        setEnabled(true);
        const result = await syncSystemCalendar(events, todos);
        Alert.alert(
          '已开启系统日历同步',
          `已同步 ${result.exported} 条日程和待办到系统日历。日程和未完成待办会单向写入手机自带日历；待办按截止日全天显示。`,
        );
        if (result.failed > 0) {
          Alert.alert(
            '部分日程没有同步',
            `有 ${result.failed} 条写入失败。已同步成功的条目不受影响，之后新建或修改的日程仍会继续写入。`,
          );
        }
      } catch (error) {
        await setSystemCalendarEnabled(false);
        await clearSystemCalendarEvents().catch(() => undefined);
        setEnabled(false);
        Alert.alert(
          '没有开启系统日历同步',
          error instanceof Error ? error.message : '请检查日历权限后重试',
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    Alert.alert(
      '关闭系统日历同步',
      '将移除由时纪流写入手机系统日历的日程和待办，不会删除您自己记在系统日历里的内容。App 内的日程不会受影响。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '关闭并移除',
          style: 'destructive',
          onPress: () => { void (async () => {
            setBusy(true);
            try {
              await setSystemCalendarEnabled(false);
              await clearSystemCalendarEvents();
              setEnabled(false);
            } catch (error) {
              Alert.alert('关闭未完成', error instanceof Error ? error.message : '请稍后重试。');
            } finally {
              setBusy(false);
            }
          })(); },
        },
      ],
    );
  }, [Alert, accountId, available, busy, enabled, events, todos]);

  return { available, enabled, busy, toggle };
}
