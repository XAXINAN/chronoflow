import type { EventItem } from '../../shared/models/api';
import { nextOccurrence } from './schedule';

export type Candidate = { event: EventItem; trigger: Date; identifier: string };
export const prefix = 'chronoflow-reminder-';

/**
 * 系统本地通知的预排上限。
 * iOS 最多保留 64 条待触发本地通知，Android 各厂商也有上限，因此保留安全余量，
 * 不通过盲目增大数量来"解决"长期不打开应用的问题。
 */
export const MAX_SCHEDULED_REMINDERS = 60;
/**
 * 滚动预排窗口：只排未来 30 天。
 * 应用回到前台、加载数据或点击通知时都会重新排程（top-up），
 * 因此长时间不打开应用时，超出窗口的提醒不会被排定 —— 这是明确的产品约束，
 * 已在 mobile/README.md 记录，并在预排被截断时向用户说明。
 */
export const REMINDER_HORIZON_MS = 30 * 24 * 60 * 60 * 1000;
/** 单个日程在一个窗口内最多预排 60 次，避免一个高频重复日程占满全部额度。 */
export const REMINDER_PER_EVENT_LIMIT = 60;

export type ReminderPlan = { candidates: Candidate[]; truncated: boolean; horizonEnd: number };

function identifierFor(event: EventItem, trigger: Date): string {
  const content = JSON.stringify([event.title, event.address, event.place_name]);
  let hash = 0;
  for (let index = 0; index < content.length; index += 1) hash = (Math.imul(hash, 31) + content.charCodeAt(index)) | 0;
  const sourceKey = event.source === 'group'
    ? `group-${event.group_event_id ?? event.id}-${event.occurrence_date ?? ''}`
    : `personal-${event.id}`;
  return `${prefix}${sourceKey}-${trigger.getTime()}-${hash >>> 0}`;
}

/**
 * 生成"从现在起、未来 horizon 内"的提醒计划。
 *
 * - 只看窗口内的发生，窗口外的提醒由下一次 top-up 补排；
 * - 按触发时间排序后截断到 limit，`truncated` 表示窗口内仍有用例没能排上
 *   （密集日程或单日程次数过多），此时界面需要告知用户。
 */
export function planReminders(
  events: EventItem[],
  now: Date = new Date(),
  options: { limit?: number; horizonMs?: number } = {},
): ReminderPlan {
  const limit = Number.isSafeInteger(options.limit) && (options.limit as number) > 0 ? options.limit as number : MAX_SCHEDULED_REMINDERS;
  const horizonMs = Number.isFinite(options.horizonMs) && (options.horizonMs as number) > 0 ? options.horizonMs as number : REMINDER_HORIZON_MS;
  const horizonEnd = now.getTime() + horizonMs;
  const candidates: Candidate[] = [];
  let truncated = false;

  for (const event of events) {
    if (event.reminder_minutes == null || !Number.isFinite(event.reminder_minutes) || event.reminder_minutes < 0) continue;
    const offset = event.reminder_minutes * 60_000;
    let after = new Date(now.getTime() + offset + 1);
    for (let count = 0; count < REMINDER_PER_EVENT_LIMIT; count += 1) {
      const occurrence = nextOccurrence(event, after);
      if (!occurrence) break;
      const start = occurrence.getTime();
      if (start > horizonEnd) break; // 窗口之外：留给下一次 top-up
      const trigger = new Date(start - offset);
      candidates.push({ event, trigger, identifier: identifierFor(event, trigger) });
      after = new Date(start + 1);
      if (count === REMINDER_PER_EVENT_LIMIT - 1) truncated = true;
    }
  }

  candidates.sort((a, b) => a.trigger.getTime() - b.trigger.getTime());
  if (candidates.length > limit) truncated = true;
  return { candidates: candidates.slice(0, limit), truncated, horizonEnd };
}

/** 兼容旧调用：只需要候选列表时使用。 */
export function reminderCandidates(events: EventItem[], now: Date = new Date(), limit = MAX_SCHEDULED_REMINDERS): Candidate[] {
  return planReminders(events, now, { limit }).candidates;
}
