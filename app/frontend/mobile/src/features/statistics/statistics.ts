import type { EventItem } from '../../shared/models/api';
import { urgencyColors } from '../../shared/styles/theme';
import { URGENCY_BANDS, URGENCY_BOUNDARIES_HOURS } from '../../shared/domain/urgency';
import type { UrgencyId } from '../../shared/domain/urgency';
import { nextOccurrence } from '../calendar/schedule';

export type UrgencyGroup = {
  id: UrgencyId;
  label: string;
  hint: string;
  color: string;
  count: number;
};

const bandColor: Record<UrgencyId, string> = {
  urgent: urgencyColors.urgent,
  soon: urgencyColors.soon,
  upcoming: urgencyColors.upcoming,
  planned: urgencyColors.planned,
  later: urgencyColors.later,
};

export function getScheduleUrgencyStats(events: EventItem[], now = Date.now()) {
  const upcoming = events
    .map(event => ({ hoursUntilStart: ((nextOccurrence(event, new Date(now))?.getTime() ?? NaN) - now) / 3_600_000 }))
    .filter(item => item.hoursUntilStart >= 0);

  const groups: UrgencyGroup[] = URGENCY_BANDS.map(band => {
    const includesLowerBound = band.minHours === 0;
    const count = upcoming.filter(({ hoursUntilStart }) => {
      const afterLowerBound = includesLowerBound
        ? hoursUntilStart >= band.minHours
        : hoursUntilStart > band.minHours;
      return afterLowerBound && hoursUntilStart <= band.maxHours;
    }).length;

    return { id: band.id, label: band.label, hint: band.hint, color: bandColor[band.id], count };
  });

  return { total: upcoming.length, groups };
}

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
