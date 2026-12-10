import type { EventItem } from '../../shared/models/api';
import { urgencyColors } from '../../shared/styles/theme';
import { nextOccurrence } from '../calendar/schedule';

export type UrgencyGroup = {
  id: 'urgent' | 'soon' | 'upcoming' | 'planned' | 'later';
  label: string;
  hint: string;
  color: string;
  count: number;
};

const urgencyBands = [
  { id: 'urgent', label: '紧急', hint: '24 小时内', color: urgencyColors.urgent, minHours: 0, maxHours: 24 },
  { id: 'soon', label: '较急', hint: '1–3 天', color: urgencyColors.soon, minHours: 24, maxHours: 72 },
  { id: 'upcoming', label: '近期', hint: '3–7 天', color: urgencyColors.upcoming, minHours: 72, maxHours: 168 },
  { id: 'planned', label: '计划中', hint: '7–30 天', color: urgencyColors.planned, minHours: 168, maxHours: 720 },
  { id: 'later', label: '远期', hint: '30 天以后', color: urgencyColors.later, minHours: 720, maxHours: Infinity },
] as const;

export function getScheduleUrgencyStats(events: EventItem[], now = Date.now()) {
  const upcoming = events
    .map(event => ({ hoursUntilStart: ((nextOccurrence(event, new Date(now))?.getTime() ?? NaN) - now) / 3_600_000 }))
    .filter(item => item.hoursUntilStart >= 0);

  const groups: UrgencyGroup[] = urgencyBands.map(band => {
    const includesLowerBound = band.minHours === 0;
    const count = upcoming.filter(({ hoursUntilStart }) => {
      const afterLowerBound = includesLowerBound
        ? hoursUntilStart >= band.minHours
        : hoursUntilStart > band.minHours;
      return afterLowerBound && hoursUntilStart <= band.maxHours;
    }).length;

    return { id: band.id, label: band.label, hint: band.hint, color: band.color, count };
  });

  return { total: upcoming.length, groups };
}

/** 紧急程度分档的时间边界（小时）：跨过这些边界时，"距开始还有多久"会换档。 */
const URGENCY_BOUNDARIES_HOURS = [0, 24, 72, 168, 720] as const;

/**
 * 下一次必须重算统计的时间戳。
 *
 * 分档只取决于"距下次发生的剩余小时数"，因此每个日程的换档时刻是
 * `发生时刻 - 边界小时数`。返回不早于 now 的最早换档时刻（等于 now 时由界面延迟 1 秒重算）；
 * 没有即将换档的日程时返回 null（空闲，不需要定时器）。
 */
export function nextUrgencyRefreshAt(events: EventItem[], now = Date.now()): number | null {
  let earliest = Infinity;
  for (const event of events) {
    const occurrence = nextOccurrence(event, new Date(now));
    if (!occurrence) continue;
    const start = occurrence.getTime();
    for (const hours of URGENCY_BOUNDARIES_HOURS) {
      const boundary = start - hours * 3_600_000;
      if (boundary >= now && boundary < earliest) earliest = boundary;
    }
  }
  return Number.isFinite(earliest) ? earliest : null;
}
