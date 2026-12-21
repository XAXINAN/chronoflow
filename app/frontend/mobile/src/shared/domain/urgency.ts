/** 紧急程度分档：列表、任务条、统计和设置页说明共用同一套规则。 */
export const URGENCY_IDS = ['urgent', 'soon', 'upcoming', 'planned', 'later'] as const;
export type UrgencyId = typeof URGENCY_IDS[number];

export type UrgencyBand = {
  id: UrgencyId;
  label: string;
  hint: string;
  minHours: number;
  maxHours: number;
};

export const URGENCY_BANDS: readonly UrgencyBand[] = [
  { id: 'urgent', label: '紧急', hint: '24 小时内', minHours: 0, maxHours: 24 },
  { id: 'soon', label: '较急', hint: '1–3 天', minHours: 24, maxHours: 72 },
  { id: 'upcoming', label: '近期', hint: '3–7 天', minHours: 72, maxHours: 168 },
  { id: 'planned', label: '计划中', hint: '7–30 天', minHours: 168, maxHours: 720 },
  { id: 'later', label: '远期', hint: '30 天以后', minHours: 720, maxHours: Number.POSITIVE_INFINITY },
] as const;

/** 跨过这些小时边界时，距开始的剩余时间会进入下一档。 */
export const URGENCY_BOUNDARIES_HOURS = [0, 24, 72, 168, 720] as const;

/** 纯函数分档；负数为逾期，归入“紧急”。 */
export function urgencyGroupForHours(hours: number): UrgencyId {
  if (hours <= 24) return 'urgent';
  if (hours <= 72) return 'soon';
  if (hours <= 168) return 'upcoming';
  if (hours <= 720) return 'planned';
  return 'later';
}
