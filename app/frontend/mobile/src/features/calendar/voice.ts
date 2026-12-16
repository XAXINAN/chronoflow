import * as DocumentPicker from 'expo-document-picker';
import { api } from '../../shared/services/api';
import type { ParsedSchedule } from './recognition';

/** 语音识别（上传音频 + 服务端 ASR + 日程解析）比普通请求慢，放宽超时。 */
const VOICE_TIMEOUT_MS = 90_000;

export type PickedVoice = { uri: string; name: string; type: string };

/** 从系统文件选择器选一个语音条（微信/钉钉等导出的 amr/mp3/m4a 等）。 */
export async function pickVoiceFile(): Promise<PickedVoice | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['audio/*'], copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return { uri: asset.uri, name: asset.name || 'voice.m4a', type: asset.mimeType || 'audio/mpeg' };
}

/** 上传音频到 `/ai/voice/recognize`，返回解析出的日程列表。 */
export async function uploadVoice(voice: PickedVoice, token: string): Promise<ParsedSchedule[]> {
  // 先把本地文件读成 Blob，再作为 multipart 上传（比直接传 { uri } 文件对象更稳）。
  const blob = await (await fetch(voice.uri)).blob();
  const form = new FormData();
  form.append('file', blob, voice.name);
  return api<ParsedSchedule[]>('/ai/voice/recognize', token, {
    method: 'POST',
    body: form,
    timeoutMs: VOICE_TIMEOUT_MS,
  });
}
