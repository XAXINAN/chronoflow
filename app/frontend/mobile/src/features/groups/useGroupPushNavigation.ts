import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import type { GroupEventItem } from '../../shared/models/api';
import { groupPushDestination, groupPushNotificationData } from './groupPush';
import type { GroupPushNotificationData } from './groupPush';
import type { GroupFocusTarget } from './useGroupsController';

type Options = {
  token: string | null;
  accountId: number | null | undefined;
  groupEvents: readonly GroupEventItem[];
  userDataFetching: boolean;
  openGroupItem: (groupId: number, target: GroupFocusTarget | null) => void;
  openNotifications: () => void;
};

/** 处理群组系统推送点击，包括 App 被系统冷启动的情况。 */
export function useGroupPushNavigation({ token, accountId, groupEvents, userDataFetching, openGroupItem, openNotifications }: Options) {
  const [pending, setPending] = useState<GroupPushNotificationData | null>(null);

  useEffect(() => {
    let active = true;
    const accept = (response: Notifications.NotificationResponse | null | undefined) => {
      if (!active || !response) return;
      if (response.actionIdentifier && response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const target = groupPushNotificationData(response);
      if (!target) return;
      setPending(target);
      try { Notifications.clearLastNotificationResponse(); } catch { /* 旧系统版本可能未实现清理，忽略即可。 */ }
    };

    try { accept(Notifications.getLastNotificationResponse()); } catch { /* 无通知响应时保持当前页面。 */ }
    const subscription = Notifications.addNotificationResponseReceivedListener(accept);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!pending || !token || accountId == null) return;
    const target = pending;
    const destination = groupPushDestination(target);
    if (destination.screen === 'notifications') {
      setPending(null);
      openNotifications();
      return;
    }
    if ((destination.eventId != null || destination.todoId != null) && userDataFetching) return;
    setPending(null);
    if (destination.eventId != null) {
      const occurrenceDate = destination.occurrenceDate
        ?? groupEvents.find(event => event.id === destination.eventId)?.occurrence_date
        ?? null;
      openGroupItem(destination.groupId, occurrenceDate == null ? null : {
        groupId: destination.groupId,
        kind: 'event',
        eventId: destination.eventId,
        occurrenceDate,
      });
      return;
    }
    openGroupItem(destination.groupId, destination.todoId == null ? null : {
      groupId: destination.groupId,
      kind: 'todo',
      todoId: destination.todoId,
    });
  }, [accountId, groupEvents, openGroupItem, openNotifications, pending, token, userDataFetching]);
}
