import { toLocalOffsetString } from './schedule';

/** Python `/ai/schedule/parse` 返回的单条日程。 */
export type ParsedSchedule = {
  title: string;
  event_date: string;
  event_time: string;
  location: string | null;
  remark: string | null;
};

/** 确认页使用的日程草稿。 */
export type RecognitionDraft = {
  title: string;
  start_at: string;
  place_name: string | null;
  notes: string | null;
  hasLocation: boolean;
};

/** 把解析结果映射成可提交的日程草稿（日期 + 时间合并为带时区偏移的 start_at）。 */
export function parsedToDraft(item: ParsedSchedule): RecognitionDraft {
  const [year, month, day] = item.event_date.split('-').map(Number);
  const [hour, minute] = item.event_time.split(':').map(Number);
  const start = new Date(year, month - 1, day, hour, minute);
  const location = (item.location ?? '').trim() || null;
  return {
    title: item.title.trim(),
    start_at: Number.isFinite(start.getTime()) ? toLocalOffsetString(start) : toLocalOffsetString(),
    place_name: location,
    notes: (item.remark ?? '').trim() || null,
    hasLocation: location !== null,
  };
}

/** 地图选点结果（与 MapPicker 的 PickedPlace 结构一致）。 */
export type Place = { name: string; latitude: number; longitude: number };

/**
 * 分级地点：
 * - 有地图选点（place）→ 用选点名称 + 坐标保存；
 * - 无选点但有地点文字 → 保留地点文本、坐标置空；
 * - 都没有 → 纯提醒类日程（place_name 为 null，可直接保存，先保存后补）。
 */
export function toEventBody(draft: RecognitionDraft, place?: Place | null) {
  const picked = place && place.name.trim() ? place : null;
  return {
    title: draft.title,
    start_at: draft.start_at,
    notes: draft.notes,
    place_name: picked ? picked.name : draft.place_name,
    address: null,
    latitude: picked ? picked.latitude : null,
    longitude: picked ? picked.longitude : null,
    recurrence: null,
    reminder_minutes: null,
  };
}
