export type RecognitionPrefill = {
  title?: string;
  time?: string;
  start_time?: string;
  end_time?: string;
  notes?: string;
};

const pad = (value: number) => String(value).padStart(2, '0');

export function validRecognitionTime(value: string | undefined): string | null {
  const raw = value?.trim() || '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return null;
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) return null;
  const normalized = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return normalized === raw ? raw : null;
}

/** 从识别结果里取第一条有内容的草稿，时间不合法时只保留可用的文本字段。 */
export function pickRecognitionPrefill(items: readonly RecognitionPrefill[]): RecognitionPrefill | null {
  for (const item of items) {
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const time = validRecognitionTime(item.time) ?? '';
    const startTime = validRecognitionTime(item.start_time) ?? '';
    const endTime = validRecognitionTime(item.end_time) ?? '';
    const notes = typeof item.notes === 'string' ? item.notes.trim() : '';
    if (title || time || startTime || endTime || notes) {
      const draft: RecognitionPrefill = {};
      if (title) draft.title = title;
      if (time) draft.time = time;
      if (startTime) draft.start_time = startTime;
      if (endTime) draft.end_time = endTime;
      if (notes) draft.notes = notes;
      return draft;
    }
  }
  return null;
}

/** 异步识别返回时只填用户还没改过的字段，避免覆盖手动输入。 */
export function mergeIfUnchanged(current: string, baseline: string, next: string): string {
  return next && current === baseline ? next : current;
}
