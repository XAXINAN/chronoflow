import * as Notifications from 'expo-notifications';
import type { EventItem } from '../../shared/models/api';

import { MAX_SCHEDULED_REMINDERS, planReminders, prefix } from './reminders';

export type ReminderSyncResult = { scheduled: number; truncated: boolean };

let queue: Promise<ReminderSyncResult> = Promise.resolve({ scheduled: 0, truncated: false });

async function reconcile(events: EventItem[]): Promise<ReminderSyncResult> {
  const plan = planReminders(events, new Date(), { limit: MAX_SCHEDULED_REMINDERS });
  const candidates = plan.candidates;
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
            // 系统铃声 + 高优先级横幅：让提醒像消息一样弹出并响铃，而非静默通知。
            sound: true,
            priority: Notifications.AndroidNotificationPriority.HIGH,
            interruptionLevel: 'timeSensitive',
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
  return { scheduled: wanted.size, truncated: plan.truncated };
}

/**
 * 重新对账本地提醒。每次都是"以当前事件为准"的完整快照：
 * 新增窗口内缺失的提醒，取消不再需要的提醒。重复调用是幂等的。
 */
export function syncReminders(events: EventItem[]): Promise<ReminderSyncResult> {
  const operation = queue.catch(() => ({ scheduled: 0, truncated: false })).then(() => reconcile(events));
  queue = operation;
  return operation;
}
