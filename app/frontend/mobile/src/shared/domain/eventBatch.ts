import type { RecognizedEntry } from './quickEntry';
import type { AttachmentItem, Recurrence } from '../models/api';
import { quickEntryDate } from './quickEntry';
import { toLocalOffsetString } from '../../features/calendar/schedule';

export type BatchDraft = RecognizedEntry & {
  latitude?: number | null;
  longitude?: number | null;
  recurrence?: Recurrence | null;
  reminder_minutes?: number | null;
  attachments?: AttachmentItem[];
};
export type BatchEvent = { title: string; start_at: string; notes: string | null; place_name: string | null; address: string | null; latitude: number | null; longitude: number | null; recurrence: Recurrence | null; reminder_minutes: number | null; attachment_ids: number[] };

export function eventBatchPayload(entries: BatchDraft[]): BatchEvent[] {
  if (entries.length < 1 || entries.length > 20) throw new Error('请选择 1 至 20 条日程');
  return entries.map((entry, index) => {
    if (!entry.title.trim()) throw new Error(`请填写第 ${index + 1} 条日程的名称`);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(entry.time)) throw new Error(`请选择第 ${index + 1} 条日程的日期和时间`);
    const date = quickEntryDate(entry.time);
    if (!date) throw new Error(`第 ${index + 1} 条日程的日期或时间无效`);
    return { title: entry.title.trim(), start_at: toLocalOffsetString(date), notes: entry.notes.trim() || null, place_name: entry.place_name.trim() || null, address: entry.address.trim() || null, latitude: entry.latitude ?? null, longitude: entry.longitude ?? null, recurrence: entry.recurrence ?? null, reminder_minutes: entry.reminder_minutes ?? null, attachment_ids: (entry.attachments ?? []).map(item => item.id) };
  });
}
