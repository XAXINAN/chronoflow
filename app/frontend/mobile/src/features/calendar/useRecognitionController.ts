import { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useAppDialog } from '../../shared/components/AppDialog';
import { api } from '../../shared/services/api';
import { recognizeImageText } from './recognitionOcr';
import { parsedToDraft, toEventBody } from './recognition';
import type { ParsedSchedule, Place, RecognitionDraft } from './recognition';
import { uploadVoice } from './voice';
import type { PickedVoice } from './voice';

export type RecognitionSource = 'camera' | 'library';

/** AI 解析调用可能比普通请求慢，放宽超时（与服务端模型单次预算相近）。 */
const PARSE_TIMEOUT_MS = 60_000;

export function useRecognitionController(token: string | null, load: (token: string) => Promise<void>) {
  const Alert = useAppDialog();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<'recognizing' | 'confirm'>('recognizing');
  const [drafts, setDrafts] = useState<RecognitionDraft[]>([]);
  const [places, setPlaces] = useState<(Place | null)[]>([]);
  const [pickIndex, setPickIndex] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

  async function start(source: RecognitionSource) {
    if (!token || open) return;
    setOpen(true);
    setPhase('recognizing');
    setDrafts([]);
    setPlaces([]);
    setPickIndex(null);
    setSelected(new Set());
    try {
      const uris = await pickImages(source);
      if (!uris.length) { setOpen(false); return; }
      const texts: string[] = [];
      for (const uri of uris) {
        const text = await recognizeImageText(uri);
        if (text) texts.push(text);
      }
      if (!texts.length) { Alert.alert('未识别到文字', '请换一张更清晰的图片重试。'); setOpen(false); return; }
      const parsed = await api<ParsedSchedule[]>('/ai/schedule/parse', token, {
        method: 'POST',
        body: JSON.stringify({ ocr_text: texts.join('\n') }),
        timeoutMs: PARSE_TIMEOUT_MS,
      });
      const mapped = parsed.map(parsedToDraft);
      if (!mapped.length) { Alert.alert('没有识别到日程', '请换一张包含日程信息的图片重试。'); setOpen(false); return; }
      setDrafts(mapped);
      setPlaces(new Array(mapped.length).fill(null));
      setSelected(new Set(mapped.map((_, index) => index)));
      setPhase('confirm');
    } catch (error) {
      setOpen(false);
      Alert.alert('识别失败', error instanceof Error ? error.message : '请稍后重试');
    }
  }

  async function startVoice(voice: PickedVoice) {
    if (!token || open) return;
    setOpen(true);
    setPhase('recognizing');
    setDrafts([]);
    setPlaces([]);
    setPickIndex(null);
    setSelected(new Set());
    try {
      const parsed = await uploadVoice(voice, token);
      const mapped = parsed.map(parsedToDraft);
      if (!mapped.length) { Alert.alert('没有识别到日程', '请重新录制或换一段语音。'); setOpen(false); return; }
      setDrafts(mapped);
      setPlaces(new Array(mapped.length).fill(null));
      setSelected(new Set(mapped.map((_, index) => index)));
      setPhase('confirm');
    } catch (error) {
      setOpen(false);
      Alert.alert('识别失败', error instanceof Error ? error.message : '请稍后重试');
    }
  }

  function toggle(index: number) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  }

  function openPicker(index: number) { setPickIndex(index); }
  function closePicker() { setPickIndex(null); }
  function setPlace(index: number, place: Place) {
    setPlaces(current => { const next = current.slice(); next[index] = place; return next; });
    setPickIndex(null);
  }

  async function saveSelected() {
    if (!token || saving || !selected.size) return;
    setSaving(true);
    const indices = [...selected].sort((a, b) => a - b);
    const failed: number[] = [];
    for (const index of indices) {
      try { await api('/events', token, { method: 'POST', body: JSON.stringify(toEventBody(drafts[index], places[index])) }); }
      catch { failed.push(index); }
    }
    setSaving(false);
    setOpen(false);
    setDrafts([]);
    setPlaces([]);
    setPickIndex(null);
    setSelected(new Set());
    if (failed.length) Alert.alert('部分日程未保存', `已保存 ${indices.length - failed.length} 条，${failed.length} 条未保存。`);
    try { await load(token); } catch { /* 列表稍后刷新 */ }
  }

  function cancel() {
    if (saving) return;
    setOpen(false);
    setDrafts([]);
    setPlaces([]);
    setPickIndex(null);
    setSelected(new Set());
  }

  return { open, phase, drafts, places, pickIndex, selected, saving, start, startVoice, toggle, saveSelected, cancel, openPicker, closePicker, setPlace };
}

async function pickImages(source: RecognitionSource): Promise<string[]> {
  const permission = source === 'camera'
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error(source === 'camera' ? '需要相机权限才能拍照识别。' : '需要相册权限才能选择图片。');
  const result = source === 'camera'
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false })
    : await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], quality: 1, exif: false, allowsMultipleSelection: true, selectionLimit: 5,
      });
  if (result.canceled || !result.assets?.length) return [];
  return result.assets.map(asset => asset.uri);
}
