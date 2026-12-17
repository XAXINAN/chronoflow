import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { toLocalOffsetString } from '../../features/calendar/schedule';
import { ATTACHMENT_MAX_COUNT, attachmentDraftKey, isPendingAttachment } from '../domain/attachments';
import type { DraftAttachment } from '../domain/attachments';
import { api } from '../services/api';
import { pickAttachmentDocuments, pickAttachmentImages, refreshAttachmentUrl } from '../services/attachments';
import type { PickedAttachment } from '../services/attachments';
export type QuickDraft = { title: string; time: string; notes: string; place_name: string; address: string };
type Props = { token: string | null; kind: 'event' | 'todo'; attachments: DraftAttachment[]; busy: boolean; onAdd: (picked: PickedAttachment[]) => Promise<{ picked: PickedAttachment; id: number }[]>; onApply: (draft: QuickDraft) => void };
export function QuickEntry({ token, kind, attachments, busy, onAdd, onApply }: Props) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<{ picked: PickedAttachment; id: number }[]>([]);
  const [draft, setDraft] = useState<QuickDraft | null>(null);
  const [working, setWorking] = useState(false);
  const [listening, setListening] = useState(false);
  const voiceBase = useRef('');
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { alive.current = false; abort.current?.abort(); ExpoSpeechRecognitionModule.abort(); }, []);
  const attachmentIds = attachments.map(attachmentDraftKey).join(',');
  useEffect(() => { setDraft(null); abort.current?.abort(); }, [attachmentIds]);
  useSpeechRecognitionEvent('start', () => setListening(true));
  useSpeechRecognitionEvent('end', () => setListening(false));
  useSpeechRecognitionEvent('result', event => { const spoken = event.results[0]?.transcript; if (spoken) { setDraft(null); setText(`${voiceBase.current}${voiceBase.current ? '\n' : ''}${spoken}`); } });
  useSpeechRecognitionEvent('error', event => { setListening(false); if (event.error !== 'aborted') Alert.alert('语音输入不可用', '请检查麦克风权限和设备语音服务，也可以直接输入文字。'); });
  async function voice() {
    if (listening) { ExpoSpeechRecognitionModule.stop(); return; }
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) { Alert.alert('语音输入不可用', '设备没有可用的语音识别服务，请直接输入文字。'); return; }
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!alive.current) return;
    if (!permission.granted) { Alert.alert('无法使用语音', '请在系统设置中允许麦克风和语音识别权限。'); return; }
    voiceBase.current = text.trim(); ExpoSpeechRecognitionModule.start({ lang: 'zh-CN', interimResults: true, continuous: false });
  }
  async function choose(source: 'image' | 'file') {
    if (working || busy) return;
    const remaining = ATTACHMENT_MAX_COUNT - attachments.length;
    if (remaining <= 0) { Alert.alert('附件数量已达上限'); return; }
    setWorking(true);
    try { const selected = source === 'image' ? await pickAttachmentImages(remaining) : await pickAttachmentDocuments(remaining); if (!alive.current) return; const accepted = await onAdd(selected); if (alive.current) { setFiles(current => [...current, ...accepted]); setDraft(null); } }
    catch (error) { Alert.alert('添加失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { if (alive.current) setWorking(false); }
  }
  async function recognize() {
    if (!token || working || busy) return;
    if (!text.trim() && !attachments.length) { Alert.alert('请输入内容或添加文件'); return; }
    if (attachments.reduce((sum, file) => sum + file.size_bytes, 0) > 7_500_000) { Alert.alert('文件过大', '用于识别的文件总大小不能超过 7.5 MB；附件仍可正常保存。'); return; }
    setWorking(true); const controller = new AbortController(); abort.current = controller;
    try {
      const encoded = await Promise.all(attachments.map(async item => {
        const picked = isPendingAttachment(item) ? { uri: item.uri } : files.find(file => file.id === item.id)?.picked;
        let temporary: File | null = null;
        try {
          const file = picked ? new File(picked.uri) : (temporary = await File.downloadFileAsync(await refreshAttachmentUrl(token, (item as { id: number }).id), new File(Paths.cache, `recognition-${Date.now()}-${(item as { id: number }).id}`)));
          return { name: item.file_name, mime_type: item.content_type, data: await file.base64() };
        } finally { if (temporary?.exists) temporary.delete(); }
      }));
      const result = await api<QuickDraft>('/ai/quick-entry', token, { method: 'POST', body: JSON.stringify({ kind, text, files: encoded, local_now: toLocalOffsetString(new Date()) }), signal: controller.signal, timeoutMs: 180_000 });
      if (alive.current) setDraft(result);
    }
    catch (error) { if (alive.current) Alert.alert('识别失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { if (alive.current) setWorking(false); }
  }
  const fields = draft ? [['名称', draft.title], ['时间', draft.time], ['备注', draft.notes], ['地点', draft.place_name], ['详细地址', draft.address]].filter(([, value]) => !!value) : [];
  return <View style={s.card}>
    <Text style={s.heading}>智能快速录入</Text><Text style={s.hint}>粘贴文字或添加文件，识别后确认并填入。文件会同时加入附件；识别支持图片、PDF、文本和 Office，总计不超过 7.5 MB。语音由设备的语音服务转换为文字。</Text>
    <TextInput value={text} onChangeText={value => { setText(value); setDraft(null); }} placeholder={kind === 'event' ? '例如：明天下午 3 点在图书馆开会' : '例如：周五下午 5 点前提交报告'} multiline editable={!working && !listening} maxLength={15000} style={s.input} textAlignVertical="top" />
    {!!attachments.length && <Text style={s.fileHint}>识别文件：{attachments.map(file => file.file_name).join('、')}</Text>}
    <View style={s.actions}>
      <Pressable onPress={() => void choose('image')} disabled={working || busy} style={s.action} accessibilityLabel="添加图片"><MaterialDesignIcons name="image-outline" size={20} color="#4b5563" /><Text style={s.actionText}>图片</Text></Pressable>
      <Pressable onPress={() => void choose('file')} disabled={working || busy} style={s.action} accessibilityLabel="添加文件"><MaterialDesignIcons name="paperclip" size={20} color="#4b5563" /><Text style={s.actionText}>文件</Text></Pressable>
      <Pressable onPress={() => void voice()} disabled={working} style={s.action} accessibilityLabel={listening ? '停止语音输入' : '语音输入'}><MaterialDesignIcons name={listening ? 'stop-circle-outline' : 'microphone-outline'} size={20} color={listening ? '#d43838' : '#4b5563'} /><Text style={s.actionText}>{listening ? '停止' : '语音'}</Text></Pressable>
      <Pressable onPress={() => void recognize()} disabled={working || busy || listening} style={[s.recognize, (working || busy || listening) && { opacity: 0.5 }]}><Text style={s.recognizeText}>{working ? '处理中…' : '识别内容'}</Text></Pressable>
    </View>
    {draft && <View style={s.preview}><Text style={s.previewTitle}>识别结果</Text>{fields.length ? fields.map(([label, value]) => <Text key={label} style={s.previewRow}>{label}：{value}</Text>) : <Text style={s.previewRow}>没有识别到明确内容，请补充信息后重试。</Text>}{kind === 'todo' && !!draft.place_name && <Text style={s.hint}>待办地点请在下方地图中选择。</Text>}{kind === 'todo' && !!draft.notes && <Text style={s.hint}>待办暂无备注字段，请按需将备注补充到名称。</Text>}{!!fields.length && <Pressable onPress={() => { onApply(draft); setDraft(null); }} style={s.apply}><Text style={s.applyText}>填入表单</Text></Pressable>}<Text style={s.hint}>未识别到的字段保持不变，请检查内容后保存。</Text></View>}
  </View>;
}
const s = StyleSheet.create({ card: { borderRadius: 14, padding: 16, backgroundColor: '#f4f6fa', marginBottom: 18 }, heading: { fontSize: 16, fontWeight: '700', color: '#202936' }, hint: { color: '#78818e', fontSize: 12, marginTop: 5, lineHeight: 18 }, input: { backgroundColor: '#fff', borderRadius: 10, marginTop: 12, minHeight: 88, padding: 12, fontSize: 15, color: '#202936' }, fileHint: { color: '#64748b', fontSize: 12, marginTop: 8 }, actions: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 12 }, action: { flexDirection: 'row', alignItems: 'center', gap: 3 }, actionText: { color: '#4b5563', fontSize: 13 }, recognize: { marginLeft: 'auto', backgroundColor: '#202936', borderRadius: 9, paddingHorizontal: 14, paddingVertical: 9 }, recognizeText: { color: '#fff', fontSize: 13, fontWeight: '600' }, preview: { marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#d9dfe8', paddingTop: 12 }, previewTitle: { color: '#202936', fontWeight: '700' }, previewRow: { color: '#4b5563', fontSize: 13, marginTop: 6 }, apply: { alignSelf: 'flex-start', marginTop: 10 }, applyText: { color: '#285ec7', fontWeight: '600' } });
