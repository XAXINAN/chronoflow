import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { api, API_URL } from '../../shared/services/api';

/** 支持的文件类型白名单（与后端一致）：Excel / Word / PDF / 图片。 */
export const FILE_IMPORT_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/bmp',
];

export const FILE_SIZE_LIMIT = 200 * 1024 * 1024;
export const FILE_SIZE_LIMIT_LABEL = '200MB';

export type ParsedSchedule = {
  row_index: number;
  title: string | null;
  start_at: string | null;
  end_at: string | null;
  place_name: string | null;
  notes: string | null;
  recurrence: { interval: number; unit: string; end_type: string; end_value: number | string } | null;
  reminder_minutes: number | null;
  errors: string[];
};

export type ParseResponse = {
  file_name: string;
  file_type: string;
  total: number;
  items: ParsedSchedule[];
};

export type BatchSaveResponse = {
  created: number;
  event_ids: number[];
  failures: { row_index: number; message: string }[];
};

export type PickedScheduleFile = { name: string; size: number; uri: string; type: string };

/** 选择一个或多个日程文件；用户取消时返回空数组。 */
export async function pickScheduleFiles(): Promise<PickedScheduleFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [...FILE_IMPORT_TYPES],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled || !result.assets?.length) return [];
  const picked: PickedScheduleFile[] = [];
  for (const asset of result.assets) {
    const type = asset.mimeType ?? '';
    const name = asset.name ?? '';
    if (!FILE_IMPORT_TYPES.includes(type)) continue; // 跳过不支持的类型，不中断其余文件。
    picked.push({ name, size: asset.size ?? 0, uri: asset.uri, type });
  }
  return picked;
}

/** 上传并解析文件，返回候选日程列表。 */
export async function parseScheduleFile(token: string, file: PickedScheduleFile): Promise<ParseResponse> {
  // content:// URI 在部分机型上 readAsStringAsync 读不了、multipart 直传也会产生异常请求体。
  // 先拷贝到缓存目录转成 file://，再读 base64 提交；失败则回退 multipart。
  let uri = file.uri;
  if (uri.startsWith('content://')) {
    try {
      const cached = (FileSystem.cacheDirectory || '') + 'fileimport_' + Date.now() + '_' + (file.name || 'upload');
      await FileSystem.copyAsync({ from: uri, to: cached });
      uri = cached;
    } catch (e) {
      console.log('[fileImport] copyAsync 失败，使用原 uri：', e instanceof Error ? e.message : e);
    }
  }
  // 策略1：读 base64 → JSON 提交 /parseBase64。
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (base64 && base64.length > 0) {
      return await api<ParseResponse>('/schedule/file/parseBase64', token, {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, filetype: file.type || '', base64 }),
        timeoutMs: 120_000,
      });
    }
  } catch (e1) {
    console.log('[fileImport] base64 路径失败，回退 multipart：', e1 instanceof Error ? e1.message : e1);
  }
  // 策略2：multipart {uri,name,type} 经 XMLHttpRequest 原生流式上传（兜底）。
  return await new Promise<ParseResponse>((resolve, reject) => {
    const form = new FormData();
    form.append('file', { uri, name: file.name, type: file.type || 'application/octet-stream' } as unknown as Blob);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}/schedule/file/parse`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.timeout = 120_000;
    let settled = false;
    const settle = (fn: () => void) => { if (!settled) { settled = true; fn(); } };
    xhr.onload = () => settle(() => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try { resolve(JSON.parse(xhr.responseText) as ParseResponse); }
        catch { reject(new Error('解析响应格式错误')); }
      } else {
        reject(new Error(`解析失败：HTTP ${xhr.status}${xhr.responseText ? ' ' + xhr.responseText.slice(0, 200) : ''}`));
      }
    });
    xhr.onerror = () => settle(() => reject(new Error('网络连接不可用：上传失败')));
    xhr.ontimeout = () => settle(() => reject(new Error('网络超时，请检查网络后重试')));
    xhr.send(form);
  });
}

/** 用户确认后的批量保存。 */
export async function batchSaveSchedules(
  token: string,
  items: Array<{ title: string; start_at: string; end_at?: string | null; place_name?: string | null;
    notes?: string | null; recurrence?: ParsedSchedule['recurrence']; reminder_minutes?: number | null }>,
): Promise<BatchSaveResponse> {
  return api<BatchSaveResponse>('/schedule/file/batchSave', token, {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}
