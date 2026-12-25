export const MAX_VOICE_RECORDING_SECONDS = 60;
export const VOICE_AUDIO_LIMIT_BYTES = 6_000_000;

const RECORDING_FORMATS = new Set(['amr', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'pcm', 'webm']);

/** 把本次语音转写追加到已经输入的快速录入文本后面，保留原有内容。 */
export function appendVoiceTranscript(existing: string, spoken: string): string {
  const transcript = spoken.trim();
  if (!transcript) return existing;
  const base = existing.trimEnd();
  return base ? `${base}\n${transcript}` : transcript;
}

/** 后端支持的音频扩展名；录制的 m4a 之外也兼容系统录音/文件的后缀。 */
export function recordingFormat(uri: string): string {
  const clean = uri.split(/[?#]/, 1)[0];
  const dot = clean.lastIndexOf('.');
  const extension = dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
  return RECORDING_FORMATS.has(extension) ? extension : 'm4a';
}
