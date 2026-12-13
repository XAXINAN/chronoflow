import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { EventItem } from '../../shared/models/api';
import { SYSTEM_CALENDAR_WINDOW_LABEL } from './systemCalendarPlan';
import {
  clearSystemCalendarData,
  readSystemCalendarEnabled,
  requestSystemCalendarPermission,
  syncSystemCalendar,
  writeSystemCalendarEnabled,
} from './systemCalendarSync';

export type SystemCalendarController = {
  enabled: boolean;
  busy: boolean;
  toggle: () => Promise<void>;
};

/**
 * 系统日历同步的界面状态。开关保存在本机；开启后数据加载/变化时
 * 自动做增量同步，关闭、退出登录或切换账号时删除专用日历。
 */
export function useSystemCalendar(events: EventItem[], accountId: number | null): SystemCalendarController {
  const Alert = useAppDialog();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const permissionAlertShown = useRef(false);
  const truncatedAlertShown = useRef(false);

  useEffect(() => {
    let active = true;
    readSystemCalendarEnabled()
      .then(value => { if (active) setEnabled(value); })
      .catch(() => {})
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready || !enabled || accountId == null) return;
    let active = true;
    void syncSystemCalendar(events, accountId).then(result => {
      if (!active) return;
      if (result.permissionDenied && !permissionAlertShown.current) {
        permissionAlertShown.current = true;
        Alert.alert(
          '无法访问系统日历',
          '系统日历权限已关闭，日程无法同步。请在系统设置中允许时纪流访问日历，或关闭此同步。',
          [
            { text: '稍后', style: 'cancel' },
            { text: '打开系统设置', onPress: () => { void Linking.openSettings().catch(() => {}); } },
          ],
        );
      }
      if (result.truncated && !truncatedAlertShown.current) {
        truncatedAlertShown.current = true;
        Alert.alert(
          '部分日程未同步',
          `同步数量超过上限，只写入了较近的日程。${SYSTEM_CALENDAR_WINDOW_LABEL}以外的日程不会写入系统日历。`,
        );
      }
    }).catch(() => {
      // 后台同步失败不打断主流程，下次加载数据时自动重试。
    });
    return () => { active = false; };
  }, [ready, enabled, accountId, events, Alert]);

  const toggle = useCallback(async () => {
    if (busy) return;
    if (!enabled) {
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
        await writeSystemCalendarEnabled(true);
        setEnabled(true);
        if (accountId != null) await syncSystemCalendar(events, accountId);
        Alert.alert(
          '已开启系统日历同步',
          `个人日程会写入系统「时纪流」日历，标题、时间、地点和备注会一并同步，每条日程的开始时间和结束时间相同。同步范围是${SYSTEM_CALENDAR_WINDOW_LABEL}，修改或删除日程后会在下次打开或回到应用时更新。`,
        );
      } catch (error) {
        Alert.alert('开启失败', error instanceof Error ? error.message : '请稍后重试。');
      } finally {
        setBusy(false);
      }
      return;
    }

    Alert.alert(
      '关闭系统日历同步',
      '将删除系统「时纪流」日历及其中已同步的日程。App 内的日程不会受影响。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '关闭并删除',
          style: 'destructive',
          onPress: () => { void (async () => {
            setBusy(true);
            try {
              await writeSystemCalendarEnabled(false);
              setEnabled(false);
              await clearSystemCalendarData();
            } catch (error) {
              Alert.alert('关闭未完成', error instanceof Error ? error.message : '请稍后重试。');
            } finally {
              setBusy(false);
            }
          })(); },
        },
      ],
    );
  }, [Alert, accountId, busy, enabled, events]);

  return { enabled, busy, toggle };
}
