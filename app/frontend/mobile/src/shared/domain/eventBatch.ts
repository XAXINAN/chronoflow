import type { RecognizedEntry } from './quickEntry';
import type { AttachmentItem, Recurrence } from '../models/api';
import type { DraftAttachment } from './attachments';
import { ATTACHMENT_MAX_COUNT } from './attachments';
import { quickEntryDate, recognizedAddress, recognizedTimeRange } from './quickEntry';
import { toLocalOffsetString } from './schedule';

export type BatchDraft = RecognizedEntry & {
  latitude?: number | null;
  longitude?: number | null;
  recurrence?: Recurrence | null;
  reminder_minutes?: number | null;
  attachments?: AttachmentItem[];
  sourceAttachments?: DraftAttachment[];
};
export type BatchEvent = { title: string; start_at: string | null; end_at: string | null; notes: string | null; place_name: string | null; address: string | null; latitude: number | null; longitude: number | null; recurrence: Recurrence | null; reminder_minutes: number | null; attachment_ids: number[] };

export function eventBatchPayload(entries: BatchDraft[]): BatchEvent[] {
  if (entries.length < 1 || entries.length > 20) throw new Error('请选择 1 至 20 条日程');
  return entries.map((entry, index) => {
    if (!entry.title.trim()) throw new Error(`请填写第 ${index + 1} 条日程的名称`);
    const { start, end } = recognizedTimeRange(entry);
    if ((!start && !end) || (start && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)) || (end && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(end))) throw new Error(`请选择第 ${index + 1} 条日程的日期和时间`);
    const startDate = start ? quickEntryDate(start) : null;
    const endDate = end ? quickEntryDate(end) : null;
    if ((start && !startDate) || (end && !endDate)) throw new Error(`第 ${index + 1} 条日程的日期或时间无效`);
    if (startDate && endDate && endDate.getTime() < startDate.getTime()) throw new Error(`第 ${index + 1} 条日程的截止时间不能早于开始时间`);
    const mapped = typeof entry.latitude === 'number' && Number.isFinite(entry.latitude) && Math.abs(entry.latitude) <= 90 && typeof entry.longitude === 'number' && Number.isFinite(entry.longitude) && Math.abs(entry.longitude) <= 180 && !!entry.place_name.trim();
    return { title: entry.title.trim(), start_at: startDate ? toLocalOffsetString(startDate) : null, end_at: endDate ? toLocalOffsetString(endDate) : null, notes: entry.notes.trim() || null, place_name: mapped ? entry.place_name.trim() : null, address: (mapped ? entry.address.trim() : recognizedAddress(entry.place_name, entry.address)) || null, latitude: mapped ? entry.latitude! : null, longitude: mapped ? entry.longitude! : null, recurrence: entry.recurrence ?? null, reminder_minutes: entry.reminder_minutes ?? null, attachment_ids: (entry.attachments ?? []).map(item => item.id) };
  });
}

/** Source files are copied separately because each stored attachment belongs to one event. */
export function batchSourceAttachments(entries: BatchDraft[]): DraftAttachment[][] {
  return entries.map((entry, index) => {
    const sources = entry.sourceAttachments ?? [];
    if (sources.length + (entry.attachments?.length ?? 0) > ATTACHMENT_MAX_COUNT) {
      throw new Error(`第 ${index + 1} 条日程最多 ${ATTACHMENT_MAX_COUNT} 个附件`);
    }
    return sources;
  });
}

/** Copy source attachments once per event; failed preparation removes all copies. */
export async function prepareBatchAttachmentCopies<T>(
  entries: BatchDraft[],
  events: BatchEvent[],
  resolve: (item: DraftAttachment) => Promise<T>,
  upload: (items: T[]) => Promise<{ added: { id: number }[]; failures: { message: string }[] }>,
  cleanup: (ids: number[]) => void,
): Promise<number[]> {
  const plans = batchSourceAttachments(entries);
  const copyIds: number[] = [];
  try {
    for (let index = 0; index < plans.length; index += 1) {
      if (!plans[index].length) continue;
      const picked = await Promise.all(plans[index].map(resolve));
      const result = await upload(picked);
      copyIds.push(...result.added.map(item => item.id));
      if (result.failures.length || result.added.length !== picked.length) throw new Error(result.failures[0]?.message || '附件上传失败，请重试');
      events[index].attachment_ids.push(...result.added.map(item => item.id));
    }
    return copyIds;
  } catch (error) {
    cleanup(copyIds);
    throw error;
  }
}
