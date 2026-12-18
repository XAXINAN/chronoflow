import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { toLocalOffsetString } from '../../features/calendar/schedule';
import { ATTACHMENT_MAX_COUNT, attachmentDraftKey, isPendingAttachment } from '../domain/attachments';
import type { DraftAttachment } from '../domain/attachments';
import { api, ApiError } from '../services/api';
import { BatchEventEditor } from './BatchEventEditor';
import { eventBatchPayload } from '../domain/eventBatch';
import type { BatchDraft, BatchEvent } from '../domain/eventBatch';
import type { EventItem } from '../models/api';
import { quickEntryTomorrowFallback, recognizedEntries } from '../domain/quickEntry';
import { deleteUnboundAttachment, pickAttachmentDocuments, pickAttachmentImages, refreshAttachmentUrl } from '../services/attachments';
import type { PickedAttachment } from '../services/attachments';
export type QuickDraft = { title: string; time: string; notes: string; place_name: string; address: string };
type QuickEntryResponse = QuickDraft & { items?: QuickDraft[]; has_more?: boolean };
type Props = { token: string | null; kind: 'event' | 'todo'; attachments: DraftAttachment[]; busy: boolean; onAdd: (picked: PickedAttachment[]) => Promise<{ picked: PickedAttachment; id: number }[]>; onApply: (draft: QuickDraft) => void; onBatchSaved?: (events: EventItem[]) => Promise<void> };
export function QuickEntry({ token, kind, attachments, busy, onAdd, onApply, onBatchSaved }: Props) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<{ picked: PickedAttachment; id: number }[]>([]);
  const [drafts, setDrafts] = useState<BatchDraft[]>([]);
  const draftRef = useRef(drafts);
  draftRef.current = drafts;
  const [working, setWorking] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const editBaseline = useRef<BatchDraft | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedDrafts, setSelectedDrafts] = useState<Set<number>>(() => new Set());
  const [batchError, setBatchError] = useState('');
  const pendingBatch = useRef<{ request_id: string; events: BatchEvent[] } | null>(null);
  const [batchLocked, setBatchLocked] = useState(false);
  const batchInFlight = useRef(false);
  const [listening, setListening] = useState(false);
  const voiceBase = useRef('');
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { alive.current = false; abort.current?.abort(); ExpoSpeechRecognitionModule.abort(); if (token && !pendingBatch.current) for (const draft of draftRef.current) for (const item of draft.attachments ?? []) void deleteUnboundAttachment(token, item.id).catch(() => {}); }, [token]);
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
        discardAttachments(drafts.flatMap(draft => draft.attachments ?? []));
        const recognized = recognizedEntries(result);
        const entries = recognized.map(item => ({ ...item, time: item.time || (recognized.length === 1 ? quickEntryTomorrowFallback(text, requestTime, encoded.length > 0) : '') }));
        const hasMoreResults = result.has_more === true;
        setHasMore(hasMoreResults);
        if (kind === 'event' && entries.length === 1 && !hasMoreResults) {
          setDrafts([]);
          if ([recognized[0].title, recognized[0].time, recognized[0].notes, recognized[0].place_name, recognized[0].address].some(value => typeof value === 'string' && value.trim())) onApply(entries[0]);
          else Alert.alert('未识别到日程');
        } else {
          setDrafts(entries);
          if (kind === 'event' && onBatchSaved && entries.length > 0) {
            Keyboard.dismiss();
            setEditingIndex(null);
            setReviewOpen(true);
          }
        }
      }
    }
    catch (error) { if (alive.current) Alert.alert('识别失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { if (alive.current) setWorking(false); }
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

  function toggleDraftSelection(index: number) {
    setSelectedDrafts(current => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  }
  function leaveSelection() { setSelecting(false); setSelectedDrafts(new Set()); }
  function discardAttachments(items: { id: number }[]) {
    if (token) for (const item of items) void deleteUnboundAttachment(token, item.id).catch(() => {});
  }
  function finishEditing() {
    if (editingIndex !== null && editBaseline.current) {
      const kept = new Set((drafts[editingIndex].attachments ?? []).map(item => item.id));
      discardAttachments((editBaseline.current.attachments ?? []).filter(item => !kept.has(item.id)));
    }
    editBaseline.current = null;
    setEditingIndex(null);
  }
  function closeReview() {
    if (editingIndex !== null) {
      const baseline = editBaseline.current;
      if (baseline) {
        const original = new Set((baseline.attachments ?? []).map(item => item.id));
        discardAttachments((drafts[editingIndex].attachments ?? []).filter(item => !original.has(item.id)));
        setDrafts(current => current.map((item, index) => index === editingIndex ? baseline : item));
      }
      editBaseline.current = null;
      setEditingIndex(null);
    }
    else if (selecting) leaveSelection();
    else setReviewOpen(false);
  }
  const edited = editingIndex === null ? null : drafts[editingIndex];
  return <View style={s.card}>
    <View style={s.editor}>
      <TextInput value={text} onChangeText={value => { discardAttachments(drafts.flatMap(draft => draft.attachments ?? [])); setText(value); setDrafts([]); }} placeholder={kind === 'event' ? '试试粘贴日程内容，快速识别名称、时间和地点' : '试试粘贴待办内容，快速识别名称、时间和地点'} placeholderTextColor="#929292" multiline editable={!working && !listening && !batchLocked} maxLength={15000} style={s.input} textAlignVertical="top" />
      {!!attachments.length && <Text style={s.fileHint} numberOfLines={2}>{attachments.map(file => file.file_name).join('  ·  ')}</Text>}
      <View style={s.toolbar}><View style={s.actions}>
        <Pressable onPress={() => void voice()} disabled={working || batchLocked} style={s.action} accessibilityRole="button" accessibilityLabel={listening ? '停止语音输入' : '语音输入'}><MaterialDesignIcons name={listening ? 'stop-circle-outline' : 'microphone-outline'} size={17} color="#555555" /><Text style={[s.actionText, listening && s.recording]}>{listening ? '停止' : '语音输入'}</Text></Pressable>
        <Pressable onPress={() => void choose('image')} disabled={working || busy || batchLocked} style={s.action} accessibilityRole="button" accessibilityLabel="添加图片识别"><MaterialDesignIcons name="image-outline" size={17} color="#555555" /><Text style={s.actionText}>图片识别</Text></Pressable>
        <Pressable onPress={() => void choose('file')} disabled={working || busy || batchLocked} style={s.action} accessibilityRole="button" accessibilityLabel="添加文件"><MaterialDesignIcons name="paperclip" size={17} color="#555555" /><Text style={s.actionText}>文件</Text></Pressable>
      </View><Pressable onPress={() => void recognize()} disabled={working || busy || listening || batchLocked} accessibilityRole="button" style={({ pressed }) => [s.recognize, (working || busy || listening || batchLocked) && s.disabled, pressed && s.pressed]}><Text style={s.recognizeText}>{working ? '处理中…' : '识别'}</Text></Pressable></View>
    </View>
    {(drafts.length > 0 || batchLocked) && kind === 'event' && onBatchSaved ? <Pressable accessibilityRole="button" onPress={() => setReviewOpen(true)} style={s.preview}>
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
    <Modal visible={reviewOpen} animationType="slide" onRequestClose={() => { if (!working && !editBusy) { closeReview(); } }}>
      <SafeAreaView style={s.reviewScreen}>
        <View style={s.reviewHeader}><Pressable disabled={working || editBusy} onPress={closeReview} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color="#242424" /></Pressable><Text style={s.reviewHeading}>{edited ? '编辑日程' : selecting ? '选择日程' : '确认日程'}</Text><View style={{ width: 27 }} /></View>
        {edited && editingIndex !== null ? <BatchEventEditor key={editingIndex} value={edited} token={token} onChange={patch => setDrafts(current => current.map((item, index) => index === editingIndex ? { ...item, ...patch } : item))} onDone={finishEditing} onBusyChange={setEditBusy} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.reviewContent}>
            {drafts.map((item, index) => <View key={index} style={s.reviewListCard}>
              <Pressable disabled={working || batchLocked} onPress={() => { if (selecting) toggleDraftSelection(index); else { editBaseline.current = item; setEditingIndex(index); } }} onLongPress={() => { if (!selecting) { setSelecting(true); setSelectedDrafts(new Set([index])); } }} accessibilityRole="button" accessibilityLabel={`${selecting ? "选择" : "编辑"}日程 ${item.title || index + 1}`} accessibilityState={selecting ? { selected: selectedDrafts.has(index) } : undefined} style={s.reviewItem}>
                <View style={s.reviewIcon}><MaterialDesignIcons name="calendar-blank-outline" size={20} color="#555555" /></View>
                <View style={s.reviewDetails}><Text style={s.reviewTitle} numberOfLines={2}>{item.title || '未命名日程'}</Text><Text style={s.reviewMeta} numberOfLines={1}>{item.time ? item.time.replace('T', ' ') : '日期和时间待选择'}{item.place_name ? ` · ${item.place_name}` : ''}</Text></View>
                <MaterialDesignIcons name={selecting ? (selectedDrafts.has(index) ? "checkbox-marked-circle" : "checkbox-blank-circle-outline") : "chevron-right"} size={20} color={selecting && selectedDrafts.has(index) ? "#242424" : "#b0b0b0"} />
              </Pressable>
            </View>)}
            {hasMore && <Text style={s.notice}>仅显示前 20 条，请分批识别剩余内容。</Text>}
            {attachments.length > 0 && <Text style={s.notice}>识别附件不会添加到日程。</Text>}
            {!!batchError && <Text style={s.reviewError}>{batchError}{batchLocked ? '，请重试确认结果；重复请求不会重复添加' : ''}</Text>}
        </ScrollView>}
        {!edited && <View style={s.reviewFooter}>{selecting ? <Pressable disabled={selectedDrafts.size === 0} onPress={() => { discardAttachments(drafts.flatMap((draft, index) => selectedDrafts.has(index) ? (draft.attachments ?? []) : [])); setDrafts(current => current.filter((_, index) => !selectedDrafts.has(index))); leaveSelection(); }} style={[s.reviewPrimary, selectedDrafts.size === 0 && s.disabled]} accessibilityRole="button"><Text style={s.reviewPrimaryText}>删除</Text></Pressable> : <Pressable disabled={working || drafts.length === 0} onPress={() => void saveBatch()} style={[s.reviewPrimary, (working || drafts.length === 0) && s.disabled]} accessibilityRole="button"><Text style={s.reviewPrimaryText}>{working ? '添加中…' : batchLocked ? '重试' : '确认添加'}</Text></Pressable>}</View>}
      </SafeAreaView>
    </Modal>
  </View>;
}
const s = StyleSheet.create({
  reviewScreen: { flex: 1, backgroundColor: '#f5f5f5', paddingTop: Platform.OS === 'android' ? 30 : 0 },
  reviewHeader: { height: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, reviewHeading: { fontSize: 17, fontWeight: '700', color: '#242424' },
  reviewContent: { padding: 16, gap: 10, flexGrow: 1 }, reviewCard: { backgroundColor: '#ffffff', borderRadius: 16, padding: 15 }, reviewListCard: { backgroundColor: '#ffffff', borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6 }, reviewItem: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 76, paddingVertical: 12 }, reviewIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#f3f3f3', alignItems: 'center', justifyContent: 'center' }, reviewDetails: { flex: 1, marginLeft: 12, marginRight: 6 }, reviewTitle: { fontSize: 15, fontWeight: '600', color: '#242424' }, reviewMeta: { fontSize: 12, color: '#858585', marginTop: 6 }, reviewDelete: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 2 }, reviewError: { color: '#c93b32', fontSize: 13 },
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
