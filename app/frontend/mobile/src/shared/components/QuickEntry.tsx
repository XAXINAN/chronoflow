import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { toLocalOffsetString } from '../../features/calendar/schedule';
import { ATTACHMENT_MAX_COUNT, attachmentDraftKey, isPendingAttachment } from '../domain/attachments';
import type { DraftAttachment } from '../domain/attachments';
import { api, ApiError } from '../services/api';
import { DateTimePickerSheet } from './DateTimePickerSheet';
import { eventBatchPayload } from '../domain/eventBatch';
import type { BatchEvent } from '../domain/eventBatch';
import { localInput } from '../../features/calendar/schedule';
import { quickEntryDate } from '../domain/quickEntry';
import type { EventItem } from '../models/api';
import { quickEntryTomorrowFallback, recognizedEntries } from '../domain/quickEntry';
import { pickAttachmentDocuments, pickAttachmentImages, refreshAttachmentUrl } from '../services/attachments';
import type { PickedAttachment } from '../services/attachments';
export type QuickDraft = { title: string; time: string; notes: string; place_name: string; address: string };
type QuickEntryResponse = QuickDraft & { items?: QuickDraft[]; has_more?: boolean };
type Props = { token: string | null; kind: 'event' | 'todo'; attachments: DraftAttachment[]; busy: boolean; onAdd: (picked: PickedAttachment[]) => Promise<{ picked: PickedAttachment; id: number }[]>; onApply: (draft: QuickDraft) => void; onBatchSaved?: (events: EventItem[]) => Promise<void> };
export function QuickEntry({ token, kind, attachments, busy, onAdd, onApply, onBatchSaved }: Props) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<{ picked: PickedAttachment; id: number }[]>([]);
  const [drafts, setDrafts] = useState<QuickDraft[]>([]);
  const [working, setWorking] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'startDate' | 'startTime' | null>(null);
  const [pickerDate, setPickerDate] = useState(new Date());
  const [batchError, setBatchError] = useState('');
  const pendingBatch = useRef<{ request_id: string; events: BatchEvent[] } | null>(null);
  const [batchLocked, setBatchLocked] = useState(false);
  const batchInFlight = useRef(false);
  const [listening, setListening] = useState(false);
  const voiceBase = useRef('');
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { alive.current = false; abort.current?.abort(); ExpoSpeechRecognitionModule.abort(); }, []);
  const attachmentIds = attachments.map(attachmentDraftKey).join(',');
  useEffect(() => { if (!pendingBatch.current) { setDrafts([]); abort.current?.abort(); } }, [attachmentIds]);
  useSpeechRecognitionEvent('start', () => setListening(true));
  useSpeechRecognitionEvent('end', () => setListening(false));
  useSpeechRecognitionEvent('result', event => { const spoken = event.results[0]?.transcript; if (spoken) { setDrafts([]); setText(`${voiceBase.current}${voiceBase.current ? '\n' : ''}${spoken}`); } });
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
    if (working || busy || pendingBatch.current) return;
    const remaining = ATTACHMENT_MAX_COUNT - attachments.length;
    if (remaining <= 0) { Alert.alert('附件数量已达上限'); return; }
    setWorking(true);
    try { const selected = source === 'image' ? await pickAttachmentImages(remaining) : await pickAttachmentDocuments(remaining); if (!alive.current) return; const accepted = await onAdd(selected); if (alive.current) { setFiles(current => [...current, ...accepted]); setDrafts([]); } }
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
      const requestTime = new Date();
      const result = await api<QuickEntryResponse>('/ai/quick-entry', token, { method: 'POST', body: JSON.stringify({ kind, text, files: encoded, local_now: toLocalOffsetString(requestTime) }), signal: controller.signal, timeoutMs: 180_000 });
      if (alive.current) {
        const entries = recognizedEntries(result);
        setHasMore(result.has_more === true);
        setDrafts(entries.map(item => ({ ...item, time: item.time || (entries.length === 1 ? quickEntryTomorrowFallback(text, requestTime, encoded.length > 0) : '') })));
      }
    }
    catch (error) { if (alive.current) Alert.alert('识别失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { if (alive.current) setWorking(false); }
  }
  function updateDraft(index: number, patch: Partial<QuickDraft>) {
    setDrafts(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }
  function openPicker(target: 'startDate' | 'startTime') {
    if (editingIndex === null) return;
    const value = drafts[editingIndex].time;
    if (target === 'startTime' && !quickEntryDate(value)) { Alert.alert('请先选择日期'); return; }
    setPickerDate(quickEntryDate(value) ?? new Date());
    setPickerTarget(target);
  }
  function confirmPicker() {
    if (editingIndex === null || !pickerTarget) return;
    const value = drafts[editingIndex].time;
    const next = localInput(pickerDate);
    updateDraft(editingIndex, { time: pickerTarget === 'startDate' && !value.includes('T') ? next.slice(0, 10) : next });
    setPickerTarget(null);
  }
  async function saveBatch() {
    if (!token || !onBatchSaved || batchInFlight.current) return;
    if (!pendingBatch.current) {
      try {
        const events = eventBatchPayload(drafts);
        const request_id = `batch_${Date.now()}_${Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('')}`;
        pendingBatch.current = { request_id, events };
      } catch (error) { Alert.alert('请检查日程', error instanceof Error ? error.message : '请检查日程'); return; }
    }
    batchInFlight.current = true; setWorking(true); setBatchError('');
    let saved: EventItem[];
    try {
      saved = await api<EventItem[]>('/events/batch', token, { method: 'POST', body: JSON.stringify(pendingBatch.current) });
    } catch (error) {
      if (error instanceof ApiError && error.status > 0 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        pendingBatch.current = null; setBatchLocked(false);
      } else setBatchLocked(true);
      if (alive.current) setBatchError(error instanceof Error ? error.message : '添加失败，请重试');
      batchInFlight.current = false; if (alive.current) setWorking(false);
      return;
    }
    pendingBatch.current = null; setBatchLocked(false); batchInFlight.current = false;
    if (alive.current) {
      setReviewOpen(false); setDrafts([]); setWorking(false);
      try { await onBatchSaved(saved); }
      catch { Alert.alert('日程已添加', '列表暂未刷新，请稍后重新打开应用查看。'); }
    }
  }

  const edited = editingIndex === null ? null : drafts[editingIndex];
  return <View style={s.card}>
    <View style={s.editor}>
      <TextInput value={text} onChangeText={value => { setText(value); setDrafts([]); }} placeholder={kind === 'event' ? '试试粘贴日程内容，快速识别名称、时间和地点' : '试试粘贴待办内容，快速识别名称、时间和地点'} placeholderTextColor="#929292" multiline editable={!working && !listening && !batchLocked} maxLength={15000} style={s.input} textAlignVertical="top" />
      {!!attachments.length && <Text style={s.fileHint} numberOfLines={2}>{attachments.map(file => file.file_name).join('  ·  ')}</Text>}
      <View style={s.toolbar}><View style={s.actions}>
        <Pressable onPress={() => void voice()} disabled={working || batchLocked} style={s.action} accessibilityRole="button" accessibilityLabel={listening ? '停止语音输入' : '语音输入'}><MaterialDesignIcons name={listening ? 'stop-circle-outline' : 'microphone-outline'} size={17} color="#555555" /><Text style={[s.actionText, listening && s.recording]}>{listening ? '停止' : '语音输入'}</Text></Pressable>
        <Pressable onPress={() => void choose('image')} disabled={working || busy || batchLocked} style={s.action} accessibilityRole="button" accessibilityLabel="添加图片识别"><MaterialDesignIcons name="image-outline" size={17} color="#555555" /><Text style={s.actionText}>图片识别</Text></Pressable>
        <Pressable onPress={() => void choose('file')} disabled={working || busy || batchLocked} style={s.action} accessibilityRole="button" accessibilityLabel="添加文件"><MaterialDesignIcons name="paperclip" size={17} color="#555555" /><Text style={s.actionText}>文件</Text></Pressable>
      </View><Pressable onPress={() => void recognize()} disabled={working || busy || listening || batchLocked} accessibilityRole="button" style={({ pressed }) => [s.recognize, (working || busy || listening || batchLocked) && s.disabled, pressed && s.pressed]}><Text style={s.recognizeText}>{working ? '处理中…' : '识别'}</Text></Pressable></View>
    </View>
    {(drafts.length > 1 || batchLocked) && kind === 'event' && onBatchSaved ? <Pressable accessibilityRole="button" onPress={() => setReviewOpen(true)} style={s.preview}>
      <View style={s.previewHeader}><Text style={s.previewTitle}>识别到 {drafts.length} 条日程</Text><Text style={s.applyText}>前往确认 ›</Text></View>
    </Pressable> : drafts.map((draft, index) => {
      const fields = [['名称', draft.title], ['时间', draft.time], ['备注', draft.notes], ['地点', draft.place_name], ['详细地址', draft.address]].filter(([, value]) => !!value);
      return <View key={index} style={s.preview}>
        <View style={s.previewHeader}><Text style={s.previewTitle}>识别结果</Text><Text style={s.previewBadge}>待确认</Text></View>
        {fields.length ? fields.map(([label, value]) => <View key={label} style={s.previewRow}><Text style={s.previewLabel}>{label}</Text><Text style={s.previewValue}>{value}</Text></View>) : <Text style={s.empty}>暂无识别结果</Text>}
        {kind === 'todo' && !!draft.place_name && <Text style={s.notice}>待办地点需在下方地图中选择。</Text>}
        {kind === 'todo' && !!draft.notes && <Text style={s.notice}>待办没有备注字段，可将备注补充到名称。</Text>}
        {!!fields.length && <Pressable onPress={() => { onApply(draft); setDrafts(current => current.filter((_, itemIndex) => itemIndex !== index)); }} accessibilityRole="button" style={s.apply}><Text style={s.applyText}>填入表单</Text><MaterialDesignIcons name="arrow-right" size={17} color="#282828" /></Pressable>}
      </View>;
    })}
    <Modal visible={reviewOpen} animationType="slide" onRequestClose={() => { if (!working) { if (editingIndex !== null) setEditingIndex(null); else setReviewOpen(false); } }}>
      <SafeAreaView style={s.reviewScreen}>
        <View style={s.reviewHeader}><Pressable disabled={working} onPress={() => editingIndex !== null ? setEditingIndex(null) : setReviewOpen(false)} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color="#242424" /></Pressable><Text style={s.reviewHeading}>{edited ? '编辑日程' : '确认日程'}</Text><View style={{ width: 27 }} /></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.reviewContent}>
          {edited && editingIndex !== null ? <View style={s.reviewCard}>
            <TextInput accessibilityLabel="日程名称" value={edited.title} onChangeText={value => updateDraft(editingIndex, { title: value })} placeholder="请输入日程名称" maxLength={200} style={s.reviewInput} />
            <View style={s.dateRow}><Pressable onPress={() => openPicker('startDate')} style={s.dateButton}><Text style={s.dateCaption}>日期</Text><Text style={s.dateValue}>{edited.time.slice(0, 10) || '选择日期'}</Text></Pressable><Pressable onPress={() => openPicker('startTime')} style={s.dateButton}><Text style={s.dateCaption}>时间</Text><Text style={s.dateValue}>{edited.time.includes('T') ? edited.time.slice(11, 16) : '选择时间'}</Text></Pressable></View>
            <TextInput accessibilityLabel="地点" value={edited.place_name} onChangeText={value => updateDraft(editingIndex, { place_name: value })} placeholder="地点" maxLength={200} style={s.reviewInput} />
            <TextInput accessibilityLabel="详细地址" value={edited.address} onChangeText={value => updateDraft(editingIndex, { address: value })} placeholder="详细地址" maxLength={500} style={s.reviewInput} />
            <TextInput accessibilityLabel="备注" value={edited.notes} onChangeText={value => updateDraft(editingIndex, { notes: value })} placeholder="备注" maxLength={4000} multiline style={s.reviewInput} />
            <Pressable onPress={() => setEditingIndex(null)} style={s.reviewPrimary}><Text style={s.reviewPrimaryText}>完成</Text></Pressable>
          </View> : <>
            {drafts.map((item, index) => <View key={index} style={s.reviewCard}>
              <Pressable disabled={working || batchLocked} onPress={() => setEditingIndex(index)} accessibilityRole="button" accessibilityLabel={`编辑日程 ${item.title || index + 1}`} style={s.reviewItem}><View style={{ flex: 1 }}><Text style={s.reviewTitle}>{item.title || '未命名日程'}</Text><Text style={s.reviewMeta}>{item.time ? item.time.replace('T', ' ') : '日期和时间待选择'}</Text>{!!item.place_name && <Text style={s.reviewMeta}>{item.place_name}</Text>}</View><MaterialDesignIcons name="chevron-right" size={22} color="#aaaaaa" /></Pressable>
              <Pressable disabled={working || batchLocked} onPress={() => setDrafts(current => current.filter((_, itemIndex) => itemIndex !== index))} accessibilityRole="button" accessibilityLabel={`删除日程 ${item.title || index + 1}`} style={s.reviewDelete}><Text style={s.reviewDeleteText}>删除</Text></Pressable>
            </View>)}
            {hasMore && <Text style={s.notice}>仅显示前 20 条，请分批识别剩余内容。</Text>}
            {attachments.length > 0 && <Text style={s.notice}>识别附件不会添加到日程。</Text>}
            {!!batchError && <Text style={s.reviewError}>{batchError}{batchLocked ? '，请重试确认结果；重复请求不会重复添加' : ''}</Text>}
          </>}
        </ScrollView>
        {!edited && <View style={s.reviewFooter}><Pressable disabled={working || drafts.length === 0} onPress={() => void saveBatch()} style={[s.reviewPrimary, (working || drafts.length === 0) && s.disabled]} accessibilityRole="button"><Text style={s.reviewPrimaryText}>{working ? '添加中…' : batchLocked ? '重试' : `确认添加（${drafts.length}）`}</Text></Pressable></View>}
        <DateTimePickerSheet target={pickerTarget} value={pickerDate} onChange={setPickerDate} onCancel={() => setPickerTarget(null)} onConfirm={confirmPicker} />
      </SafeAreaView>
    </Modal>
  </View>;
}
const s = StyleSheet.create({
  reviewScreen: { flex: 1, backgroundColor: '#f5f5f5', paddingTop: Platform.OS === 'android' ? 30 : 0 },
  reviewHeader: { height: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, reviewHeading: { fontSize: 17, fontWeight: '700', color: '#242424' },
  reviewContent: { padding: 16, gap: 12, flexGrow: 1 }, reviewCard: { backgroundColor: '#ffffff', borderRadius: 16, padding: 15 }, reviewItem: { flexDirection: 'row', alignItems: 'center', minHeight: 52 }, reviewTitle: { fontSize: 15, fontWeight: '600', color: '#242424' }, reviewMeta: { fontSize: 13, color: '#777777', marginTop: 6 }, reviewDelete: { alignSelf: 'flex-end', paddingVertical: 8, paddingLeft: 16 }, reviewDeleteText: { color: '#c93b32', fontSize: 13 }, reviewError: { color: '#c93b32', fontSize: 13 },
  reviewInput: { minHeight: 46, borderRadius: 12, paddingHorizontal: 13, marginBottom: 10, backgroundColor: '#f4f4f4', color: '#242424', fontSize: 14 }, dateRow: { flexDirection: 'row', gap: 10, marginBottom: 10 }, dateButton: { flex: 1, minHeight: 56, borderRadius: 12, padding: 10, backgroundColor: '#f4f4f4' }, dateCaption: { color: '#888888', fontSize: 11 }, dateValue: { color: '#242424', fontSize: 14, marginTop: 4 }, reviewFooter: { padding: 16, backgroundColor: '#ffffff' }, reviewPrimary: { minHeight: 46, borderRadius: 12, backgroundColor: '#242424', alignItems: 'center', justifyContent: 'center' }, reviewPrimaryText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  card: { borderRadius: 12, padding: 0, backgroundColor: '#ffffff', marginBottom: 18 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  mark: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#e5e5e5', alignItems: 'center', justifyContent: 'center' },
  headingGroup: { flex: 1, marginLeft: 10 }, heading: { fontSize: 16, fontWeight: '700', color: '#222222' }, subheading: { fontSize: 11, marginTop: 3, color: '#737373' },
  attachmentCount: { color: '#737373', fontSize: 11, fontWeight: '600' },
  editor: { backgroundColor: '#fff', borderRadius: 15, paddingHorizontal: 13, paddingTop: 3 },
  input: { minHeight: 82, paddingTop: 12, paddingBottom: 8, fontSize: 15, lineHeight: 22, color: '#242424' },
  fileHint: { color: '#707070', fontSize: 12, lineHeight: 18, paddingBottom: 8 },
  toolbar: { paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }, actions: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 32, paddingHorizontal: 6, backgroundColor: '#f5f5f5', borderRadius: 4 }, actionText: { color: '#555555', fontSize: 12, fontWeight: '600' }, recording: { color: '#a44338' },
  recognize: { backgroundColor: '#f5222d', borderRadius: 5, paddingHorizontal: 17, minHeight: 32, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' }, recognizeText: { color: '#fff', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.8 },
  preview: { marginTop: 14, backgroundColor: '#fff', borderRadius: 15, padding: 14 }, previewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }, previewTitle: { color: '#222222', fontSize: 14, fontWeight: '700' }, previewBadge: { color: '#777777', fontSize: 11 },
  previewRow: { flexDirection: 'row', paddingTop: 9, gap: 10 }, previewLabel: { color: '#808080', fontSize: 12, width: 48 }, previewValue: { flex: 1, color: '#333333', fontSize: 13, lineHeight: 19 }, empty: { color: '#808080', fontSize: 13, paddingVertical: 9 }, notice: { color: '#666666', fontSize: 12, lineHeight: 18, marginTop: 8 },
  apply: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 13 }, applyText: { color: '#282828', fontSize: 13, fontWeight: '700' },
});
