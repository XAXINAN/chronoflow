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
    <View style={s.header}>
      <View style={s.mark}><MaterialDesignIcons name="text-box-outline" size={19} color="#282828" /></View>
      <View style={s.headingGroup}><Text style={s.heading}>快速录入</Text><Text style={s.subheading}>文字、图片或文件 · 限 7.5 MB</Text></View>
      {attachments.length > 0 && <Text style={s.attachmentCount}>{attachments.length} 个附件</Text>}
    </View>
    <View style={s.editor}>
      <TextInput value={text} onChangeText={value => { setText(value); setDraft(null); }} placeholder={kind === 'event' ? '写下日程，如明天下午三点开会' : '写下待办，如周五前提交报告'} placeholderTextColor="#929292" multiline editable={!working && !listening} maxLength={15000} style={s.input} textAlignVertical="top" />
      {!!attachments.length && <Text style={s.fileHint} numberOfLines={2}>{attachments.map(file => file.file_name).join('  ·  ')}</Text>}
      <View style={s.toolbar}>
        <View style={s.actions}>
          <Pressable onPress={() => void choose('image')} disabled={working || busy} style={s.action} accessibilityRole="button" accessibilityLabel="添加图片"><MaterialDesignIcons name="image-outline" size={19} color="#555555" /><Text style={s.actionText}>图片</Text></Pressable>
          <Pressable onPress={() => void choose('file')} disabled={working || busy} style={s.action} accessibilityRole="button" accessibilityLabel="添加文件"><MaterialDesignIcons name="paperclip" size={19} color="#555555" /><Text style={s.actionText}>文件</Text></Pressable>
          <Pressable onPress={() => void voice()} disabled={working} style={s.action} accessibilityRole="button" accessibilityLabel={listening ? '停止语音输入' : '语音输入'}><MaterialDesignIcons name={listening ? 'stop-circle-outline' : 'microphone-outline'} size={19} color={listening ? '#a44338' : '#555555'} /><Text style={[s.actionText, listening && s.recording]}>{listening ? '停止' : '语音'}</Text></Pressable>
        </View>
      </View>
    </View>
    <Pressable onPress={() => void recognize()} disabled={working || busy || listening} accessibilityRole="button" style={({ pressed }) => [s.recognize, (working || busy || listening) && s.disabled, pressed && s.pressed]}><MaterialDesignIcons name="text-box-check-outline" size={17} color="#fff" /><Text style={s.recognizeText}>{working ? '处理中…' : '识别并预览'}</Text></Pressable>
    {draft && <View style={s.preview}><View style={s.previewHeader}><Text style={s.previewTitle}>识别结果</Text><Text style={s.previewBadge}>待确认</Text></View>{fields.length ? fields.map(([label, value]) => <View key={label} style={s.previewRow}><Text style={s.previewLabel}>{label}</Text><Text style={s.previewValue}>{value}</Text></View>) : <Text style={s.empty}>没有识别到明确内容</Text>}{kind === 'todo' && !!draft.place_name && <Text style={s.notice}>待办地点需在下方地图中选择。</Text>}{kind === 'todo' && !!draft.notes && <Text style={s.notice}>待办没有备注字段，可将备注补充到名称。</Text>}{!!fields.length && <Pressable onPress={() => { onApply(draft); setDraft(null); }} accessibilityRole="button" style={s.apply}><Text style={s.applyText}>填入表单</Text><MaterialDesignIcons name="arrow-right" size={17} color="#282828" /></Pressable>}</View>}
  </View>;
}
const s = StyleSheet.create({
  card: { borderRadius: 22, padding: 16, backgroundColor: '#f2f2f2', borderWidth: 1, borderColor: '#e5e5e5', marginBottom: 18 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  mark: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#e5e5e5', alignItems: 'center', justifyContent: 'center' },
  headingGroup: { flex: 1, marginLeft: 10 }, heading: { fontSize: 16, fontWeight: '700', color: '#222222' }, subheading: { fontSize: 11, marginTop: 3, color: '#737373' },
  attachmentCount: { color: '#737373', fontSize: 11, fontWeight: '600' },
  editor: { backgroundColor: '#fff', borderRadius: 15, paddingHorizontal: 13, paddingTop: 3 },
  input: { minHeight: 82, paddingTop: 12, paddingBottom: 8, fontSize: 15, lineHeight: 22, color: '#242424' },
  fileHint: { color: '#707070', fontSize: 12, lineHeight: 18, paddingBottom: 8 },
  toolbar: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#eeeeee', paddingVertical: 9 }, actions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }, actionText: { color: '#555555', fontSize: 12, fontWeight: '600' }, recording: { color: '#a44338' },
  recognize: { backgroundColor: '#282828', borderRadius: 13, marginTop: 11, minHeight: 43, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' }, recognizeText: { color: '#fff', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.8 },
  preview: { marginTop: 14, backgroundColor: '#fff', borderRadius: 15, padding: 14 }, previewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }, previewTitle: { color: '#222222', fontSize: 14, fontWeight: '700' }, previewBadge: { color: '#777777', fontSize: 11 },
  previewRow: { flexDirection: 'row', paddingTop: 9, gap: 10 }, previewLabel: { color: '#808080', fontSize: 12, width: 48 }, previewValue: { flex: 1, color: '#333333', fontSize: 13, lineHeight: 19 }, empty: { color: '#808080', fontSize: 13, paddingVertical: 9 }, notice: { color: '#666666', fontSize: 12, lineHeight: 18, marginTop: 8 },
  apply: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 13 }, applyText: { color: '#282828', fontSize: 13, fontWeight: '700' },
});
