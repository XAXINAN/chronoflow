import * as Notifications from 'expo-notifications';
import type { EventItem } from '../../shared/models/api';

import { reminderCandidates, prefix } from './reminders';

let queue: Promise<void> = Promise.resolve();

async function reconcile(events: EventItem[]) {
  const candidates = reminderCandidates(events);
  // 注意：权限只影响"能否新增"，不影响"能否清理"。
  // 用户撤销通知权限后，仍必须取消此前排定的提醒，否则会残留幽灵通知。
  const permission = candidates.length ? await Notifications.getPermissionsAsync() : null;
  const canSchedule = permission?.granted === true;

  const existing = (await Notifications.getAllScheduledNotificationsAsync()).filter(item => item.identifier.startsWith(prefix));
  const oldIds = new Set(existing.map(item => item.identifier));
  const wanted = new Set(canSchedule ? candidates.map(item => item.identifier) : []);
  const added: string[] = [];

  if (canSchedule) {
    try {
      for (const { event, trigger, identifier } of candidates) {
        if (oldIds.has(identifier)) continue;
        await Notifications.scheduleNotificationAsync({
          identifier,
          content: {
            title: event.title,
            body: event.address ? `详细地址：${event.address}` : event.place_name ? `地点：${event.place_name}` : '日程即将开始',
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: trigger },
        });
        added.push(identifier);
      }
    } catch (error) {
      await Promise.allSettled(added.map(id => Notifications.cancelScheduledNotificationAsync(id)));
      throw error;
    }
  }

  await Promise.all(existing.filter(item => !wanted.has(item.identifier)).map(item => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}

export function syncReminders(events: EventItem[]) {
  const operation = queue.catch(() => {}).then(() => reconcile(events));
  queue = operation;
  return operation;
}
