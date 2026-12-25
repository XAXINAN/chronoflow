import type { EventItem } from '../../shared/models/api';
import { nextOccurrence } from './schedule';

/**
 * 系统日历单向导出的纯数据计划器（专用本地日历「时纪流」模式）。
 *
 * 这里刻意不碰 React Native / 原生模块：导出内容长什么样、范围窗口、800 条截断、
 * 发生 key 与内容指纹这些规则都可以单测；真正的设备操作（创建/写专用日历、按指纹
 * 对账增改删）在 `native/calendar/CalendarSyncModule.java` 与 `systemCalendarIos.ts`。
 *
 * 规则以 TR-MOBILE-02 / PRD 3.6 为准：
 *   - 仅个人日程（不导出待办）
 *   - 范围最近 30 天至未来 180 天
 *   - 每条为点时间（起止相同）
 *   - 单次最多 800 条，超出截断并提示
 *   - 按发生 key（`eventId@startMillis`）+ 内容指纹做增量对账
 */

/** 专用本地日历的显示名。 */
export const SYSTEM_CALENDAR_CALENDAR_NAME = '时纪流';
/** 写进系统日历时附加的来源说明。 */
export const SYSTEM_CALENDAR_SOURCE_NOTE = '来自时纪流';
/** 首次开启同步时的回填时间窗：往前 30 天、往后 180 天。 */
export const SYSTEM_CALENDAR_BACKFILL_DAYS_BACK = 30;
export const SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD = 180;
/** 单次同步最多写入的条数；超出截断并提示。 */
export const SYSTEM_CALENDAR_MAX_EVENTS = 800;
export const SYSTEM_CALENDAR_TIMEZONE = 'Asia/Shanghai';
/** App 日程只有一个时间点；系统日历里开始与结束时间相同，不占用时段。 */
export const SYSTEM_CALENDAR_DURATION_MS = 0;

export interface SystemCalendarEvent {
  eventId: number;
  title: string;
  /** 绝对时刻（epoch 毫秒），系统日历按这个值落库 */
  startMillis: number;
  endMillis: number;
  allDay: boolean;
  timezone: string;
  description: string;
  locationName: string;
  locationDetail: string;
  locationAddress: string;
}

/** 一次发生的完整对账条目：发生 key + 内容指纹 + 原生字段。 */
export interface SystemCalendarPlanEntry extends SystemCalendarEvent {
  /** 发生 key：`eventId@startMillis`，是对账的稳定主键。 */
  key: string;
  /** 标题/时间/地点/备注变化时指纹变化，触发系统日历更新。 */
  fingerprint: string;
}

export interface SystemCalendarPlan {
  entries: SystemCalendarPlanEntry[];
  /** 范围内发生超过上限，被截断（仅写入前 800 条）。 */
  truncated: boolean;
}

/** 把日程转成原生模块要的字段；时间坏掉的条目直接抛错。 */
export function buildSystemCalendarEvent(event: EventItem): SystemCalendarEvent {
  const startMillis = Date.parse(event.start_at);
  if (!Number.isFinite(startMillis)) {
    throw new Error(`日程时间格式不正确：${event.title}`);
  }
  // 目标应用的日程只有一个时间点：开始与结束时间相同。
  return {
    eventId: event.id,
    title: event.title,
    startMillis,
    endMillis: startMillis + SYSTEM_CALENDAR_DURATION_MS,
    allDay: false,
    timezone: SYSTEM_CALENDAR_TIMEZONE,
    description: event.notes ?? '',
    locationName: event.place_name ?? '',
    locationDetail: '',
    locationAddress: event.address ?? '',
  };
}

/** 发生内容指纹：标题/时间/地点/备注任一变化都会改变指纹。 */
export function systemCalendarFingerprint(event: EventItem, startMillis: number): string {
  return JSON.stringify([event.id, startMillis, event.title, event.place_name ?? '', event.address ?? '', event.notes ?? '']);
}

/** 展开单条日程在范围内的所有发生（按应用规则排除跳过日期），结果不带 RRULE。 */
export function systemCalendarEventOccurrences(
  event: EventItem,
  rangeStart: Date,
  rangeEnd: Date,
): SystemCalendarEvent[] {
  const base = buildSystemCalendarEvent(event);
  const result: SystemCalendarEvent[] = [];
  let cursor = rangeStart.getTime() - 1;
  while (true) {
    const occurrence = nextOccurrence(event, new Date(cursor));
    if (!occurrence || occurrence.getTime() > rangeEnd.getTime()) return result;
    const startMillis = occurrence.getTime();
    result.push({ ...base, startMillis, endMillis: startMillis + SYSTEM_CALENDAR_DURATION_MS });
    cursor = startMillis + 1;
  }
}

/** 单条日程在范围内的发生，带发生 key 与内容指纹（供单条日程对账使用）。 */
export function planEventOccurrences(
  event: EventItem,
  rangeStart: Date,
  rangeEnd: Date,
): SystemCalendarPlanEntry[] {
  const base = buildSystemCalendarEvent(event);
  const entries: SystemCalendarPlanEntry[] = [];
  let cursor = rangeStart.getTime() - 1;
  while (true) {
    const occurrence = nextOccurrence(event, new Date(cursor));
    if (!occurrence || occurrence.getTime() > rangeEnd.getTime()) break;
    const startMillis = occurrence.getTime();
    entries.push({
      ...base,
      key: `${event.id}@${startMillis}`,
      fingerprint: systemCalendarFingerprint(event, startMillis),
      startMillis,
      endMillis: startMillis + SYSTEM_CALENDAR_DURATION_MS,
    });
    cursor = startMillis + 1;
  }
  return entries;
}

/** 全量计划：范围内所有个人日程的发生，最多 maxEvents 条；超出截断并置 truncated。 */
export function planSystemCalendarSync(
  events: EventItem[],
  rangeStart: Date,
  rangeEnd: Date,
  maxEvents: number = SYSTEM_CALENDAR_MAX_EVENTS,
): SystemCalendarPlan {
  const entries: SystemCalendarPlanEntry[] = [];
  const seen = new Set<string>();
  let truncated = false;
  outer: for (const event of events) {
    for (const entry of planEventOccurrences(event, rangeStart, rangeEnd)) {
      if (entries.length >= maxEvents) {
        truncated = true;
        break outer;
      }
      if (!seen.has(entry.key)) {
        seen.add(entry.key);
        entries.push(entry);
      }
    }
  }
  return { entries, truncated };
}

/** 首次开启同步时回填的时间窗：往前 30 天零点到往后 180 天结束。 */
export function systemCalendarBackfillWindow(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - SYSTEM_CALENDAR_BACKFILL_DAYS_BACK);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + SYSTEM_CALENDAR_BACKFILL_DAYS_FORWARD);
  return { start, end };
}
