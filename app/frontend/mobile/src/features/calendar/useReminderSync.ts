import { useCallback, useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { EventItem } from '../../shared/models/api';
import { syncReminders } from './syncReminders';

/**
 * 日程提醒对账（top-up）。数据变化、回到前台、点击通知时补齐最近窗口的提醒；
 * 退出登录/会话失效时清空已排程提醒。
 */
export function useReminderSync(events: EventItem[], token: string | null, accountId: number | null) {
  const Alert = useAppDialog();
  const latestEvents = useRef(events);
  latestEvents.current = events;
  const reminderLimitShown = useRef(false);

  const applyReminders = useCallback(async (list: EventItem[]) => {
    const result = await syncReminders(list);
    if (result.truncated && !reminderLimitShown.current) {
      reminderLimitShown.current = true;
      Alert.alert(
        '提醒排定数量有限',
        '为保证系统通知可靠，最多预排未来 30 天内的 60 条提醒。超出部分会在你下次打开应用、回到前台或点击任一提醒时自动补充；长时间不打开应用时，较远的提醒可能收不到。',
      );
    }
  }, [Alert]);

  useEffect(() => {
    if (!token || accountId == null) return;
    void applyReminders(events).catch(error => Alert.alert(
      '提醒同步失败',
      error instanceof Error ? error.message : '请稍后重新打开应用以重试。',
    ));
  }, [events, token, accountId, applyReminders, Alert]);

  const previousToken = useRef(token);
  useEffect(() => {
    if (previousToken.current && !token) {
      reminderLimitShown.current = false;
      void syncReminders([]).catch(() => Alert.alert('提醒清理失败', '请检查系统通知设置后重试。'));
    }
    previousToken.current = token;
  }, [token, Alert]);

  useEffect(() => {
    if (!token || accountId == null) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void applyReminders(latestEvents.current).catch(() => {});
    });
    return () => subscription.remove();
  }, [token, accountId, applyReminders]);

  // 点击提醒回到应用也是补充排程的时机：用户可能很久没有主动打开应用。
  useEffect(() => {
    if (!token) return;
    const subscription = Notifications.addNotificationResponseReceivedListener(() => {
      void applyReminders(latestEvents.current).catch(() => {});
    });
    return () => subscription.remove();
  }, [token, applyReminders]);
}
