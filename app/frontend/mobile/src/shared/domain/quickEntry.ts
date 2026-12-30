/** Parse a local date or local minute without inventing a time for date-only input. */
export function quickEntryDate(value: string, fallback: Date = new Date()): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value);
  if (!match || !Number.isFinite(fallback.getTime())) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const hour = match[4] === undefined ? fallback.getHours() : Number(match[4]);
  const minute = match[5] === undefined ? fallback.getMinutes() : Number(match[5]);
  const date = new Date(year, month - 1, day, hour, minute);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day && date.getHours() === hour && date.getMinutes() === minute ? date : null;
}

/** Preserve the existing form time when recognition only supplied a date. */
export function quickEntryLocalValue(value: string, current: string): string | null {
  const date = quickEntryDate(value, new Date(current));
  if (!date) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Recover an unambiguous leading relative date if an older service omits it. */
export function quickEntryTomorrowFallback(text: string, now: Date, hasFiles: boolean): string {
  if (hasFiles || !Number.isFinite(now.getTime()) || !/^\s*明天(?=[\u4e00-\u9fff\s，,])/.test(text)) return '';
  const rest = text.slice(text.indexOf('明天') + 2);
  if (/今天|后天|大后天|昨天|下周|本周|这周|周[一二三四五六日天]|星期|\d+[月日号点时:：]|上午|下午|晚上|中午|凌晨|之前|以前|以后|之后|前后|截至|截止|取消|不要|不用|不是|或者|还是/.test(rest)) return '';
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
}

export type RecognizedEntry = { title: string; time: string; start_time?: string; end_time?: string; notes: string; place_name: string; address: string };

/** 新识别结果使用 start_time/end_time；旧服务只返回 time 时按开始时间兼容。 */
export function recognizedTimeRange(entry: { time?: string; start_time?: string; end_time?: string }): { start: string; end: string } {
  const structured = typeof entry.start_time === 'string' || typeof entry.end_time === 'string';
  if (structured) return { start: (entry.start_time ?? '').trim(), end: (entry.end_time ?? '').trim() };
  return { start: (entry.time ?? '').trim(), end: '' };
}

export function recognizedTimeLabel(entry: { time?: string; start_time?: string; end_time?: string }): string {
  const { start, end } = recognizedTimeRange(entry);
  const format = (value: string) => value.replace('T', ' ');
  if (start && end) return `${format(start)}–${format(end)}`;
  if (start) return `开始于 ${format(start)}`;
  if (end) return `结束于 ${format(end)}`;
  return '';
}

/** Recognition text is not a map selection; keep it as a detailed address. */
export function recognizedAddress(placeName: string | null | undefined, address: string | null | undefined): string {
  const place = (placeName ?? '').trim();
  const detail = (address ?? '').trim();
  if (!place) return detail;
  if (!detail || place.includes(detail)) return place;
  if (detail.includes(place)) return detail;
  return `${place} ${detail}`;
}

export function recognizedEventEntry(entry: RecognizedEntry): RecognizedEntry {
  return {
    title: entry.title ?? '', time: entry.time ?? '',
    ...(entry.start_time !== undefined ? { start_time: entry.start_time } : {}),
    ...(entry.end_time !== undefined ? { end_time: entry.end_time } : {}),
    notes: entry.notes ?? '', place_name: '', address: recognizedAddress(entry.place_name, entry.address),
  };
}

/** Accept both the current single-result response and the multi-result response. */
export function recognizedEntries(result: RecognizedEntry & { items?: RecognizedEntry[] }): RecognizedEntry[] {
  return Array.isArray(result.items) && result.items.length > 0 ? result.items : [result];
}

/** Quick-entry files are independent until recognition succeeds. */
export function quickEntryAttachments<T extends { pending?: boolean; id?: number }>(attachments: T[], files: { pending: T; id?: number }[]): T[] {
  return files.flatMap(file => {
    if (file.id === undefined) return [file.pending];
    const saved = attachments.find(item => item.pending !== true && item.id === file.id);
    return saved ? [saved] : [];
  });
}
