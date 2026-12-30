import * as themeTokens from '../../shared/styles/theme';
import { danger, inkStrong, surface } from '../../shared/styles/theme';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, Modal, PanResponder, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { toLocalOffsetString } from '../../shared/domain/schedule';
import { ATTACHMENT_MAX_COUNT, attachmentDraftKey, attachmentIconName, createPendingAttachment, isPendingAttachment } from '../../shared/domain/attachments';
import type { DraftAttachment, PendingAttachment } from '../../shared/domain/attachments';
import { ApiError } from '../../shared/services/api';
import { requestQuickEntry, saveEventBatch } from './quickEntryService';
import { appendVoiceTranscript } from './voice';
import { useRealtimeVoice } from './useRealtimeVoice';
import { BatchEventEditor } from '../calendar/BatchEventEditor';
import { AppDialogBridge, AppDialogProvider, useAppDialog } from '../../shared/components/AppDialog';
import type { DialogApi } from '../../shared/components/AppDialog';
import { styles as appStyles } from '../../shared/styles/appStyles';
import { eventBatchPayload, prepareBatchAttachmentCopies } from '../../shared/domain/eventBatch';
import type { BatchDraft, BatchEvent } from '../../shared/domain/eventBatch';
import type { AttachmentItem, EventItem } from '../../shared/models/api';
import { quickEntryAttachments, quickEntryTomorrowFallback, recognizedEntries, recognizedEventEntry, recognizedTimeLabel, recognizedTimeRange } from '../../shared/domain/quickEntry';
import type { RecognizedEntry } from '../../shared/domain/quickEntry';
import { captureAttachmentPhoto, deleteUnboundAttachment, pickAttachmentDocuments, pickAttachmentImages, refreshAttachmentUrl, uploadPickedAttachments } from '../../shared/services/attachments';
import type { PickedAttachment } from '../../shared/services/attachments';
export type QuickDraft = RecognizedEntry;
type Props = { token: string | null; kind: 'event' | 'todo'; attachments: DraftAttachment[]; busy: boolean; onAdd: (picked: PickedAttachment[]) => Promise<{ picked: PickedAttachment; id: number }[]>; onRemove: (item: DraftAttachment) => void; onApply: (draft: QuickDraft) => void; onBatchSaved?: (events: EventItem[]) => Promise<void> };
export function QuickEntry(props: Props) {
  return <AppDialogProvider><QuickEntryContent {...props} /></AppDialogProvider>;
}

function QuickEntryContent({ token, kind, attachments, busy, onAdd, onRemove, onApply, onBatchSaved }: Props) {
  const Alert = useAppDialog();
  const reviewDialog = useRef<DialogApi | null>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<{ picked: PickedAttachment; pending: PendingAttachment; id?: number }[]>([]);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const [drafts, setDrafts] = useState<BatchDraft[]>([]);
  const draftRef = useRef(drafts);
  draftRef.current = drafts;
  const [working, setWorking] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [imageChoiceOpen, setImageChoiceOpen] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const editBaseline = useRef<BatchDraft | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedDrafts, setSelectedDrafts] = useState<Set<number>>(() => new Set());
  const [batchError, setBatchError] = useState('');
  const pendingBatch = useRef<{ request_id: string; events: BatchEvent[]; copyIds: number[] } | null>(null);
  const [batchLocked, setBatchLocked] = useState(false);
  const batchInFlight = useRef(false);
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);
  const voice = useRealtimeVoice({
    token,
    onFinal: transcript => { setDrafts([]); setText(current => appendVoiceTranscript(current, transcript)); },
    onError: message => Alert.alert('语音识别失败', message),
  });
  const [cancelArmed, setCancelArmed] = useState(false);
  const cancelArmedRef = useRef(false);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const voiceBusy = voice.phase !== 'idle';
  const voiceControlsRef = useRef({ disabled: true });
  voiceControlsRef.current.disabled = working || busy || batchLocked || voiceBusy;
  const voiceResponder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (voiceResponder.current === null) {
    voiceResponder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => !voiceControlsRef.current.disabled,
      onMoveShouldSetPanResponder: () => false,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        cancelArmedRef.current = false;
        setCancelArmed(false);
        void voiceRef.current.start();
      },
      onPanResponderMove: (_event, gesture) => {
        const next = gesture.dy < -80;
        if (next !== cancelArmedRef.current) { cancelArmedRef.current = next; setCancelArmed(next); }
      },
      onPanResponderRelease: () => {
        const cancel = cancelArmedRef.current;
        cancelArmedRef.current = false; setCancelArmed(false);
        voiceRef.current.finish(cancel);
      },
      onPanResponderTerminate: () => {
        cancelArmedRef.current = false; setCancelArmed(false);
        voiceRef.current.finish(true);
      },
    });
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
      if (token && !pendingBatch.current) for (const draft of draftRef.current) for (const item of draft.attachments ?? []) void deleteUnboundAttachment(token, item.id).catch(() => {});
    };
  }, [token]);
  const recognitionAttachments = quickEntryAttachments<DraftAttachment>(attachments, files);
  async function choose(source: 'image' | 'file' | 'camera') {
    if (working || busy || pendingBatch.current || voiceBusy) return;
    const remaining = ATTACHMENT_MAX_COUNT - attachments.length - files.filter(file => file.id === undefined).length;
    if (remaining <= 0) { Alert.alert('附件数量已达上限'); return; }
    setWorking(true);
    try { const selected = source === 'image' ? await pickAttachmentImages(remaining) : source === 'camera' ? [await captureAttachmentPhoto()].filter(item => item !== null) : await pickAttachmentDocuments(remaining); if (alive.current && selected.length) { setFiles(current => [...current, ...selected.map(picked => ({ picked, pending: createPendingAttachment(picked) }))]); setDrafts([]); } }
    catch (error) { Alert.alert('添加失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { if (alive.current) setWorking(false); }
  }
  async function recognize() {
    if (!token || working || busy || voiceBusy) return;
    if (!text.trim() && !recognitionAttachments.length) { Alert.alert('请输入内容或添加文件'); return; }
    if (attachments.length + files.filter(file => file.id === undefined).length > ATTACHMENT_MAX_COUNT) { Alert.alert('附件数量已达上限', `最多添加 ${ATTACHMENT_MAX_COUNT} 个附件。`); return; }
    if (recognitionAttachments.reduce((sum, file) => sum + file.size_bytes, 0) > 7_500_000) { Alert.alert('文件过大', '识别文件不能超过 7.5 MB，附件仍会保留。'); return; }
    setWorking(true); const controller = new AbortController(); abort.current = controller;
    try {
      const encoded = await Promise.all(recognitionAttachments.map(async item => {
        const picked = isPendingAttachment(item) ? { uri: item.uri } : files.find(file => file.id === item.id)?.picked;
        let temporary: File | null = null;
        try {
          const file = picked ? new File(picked.uri) : (temporary = await File.downloadFileAsync(await refreshAttachmentUrl(token, (item as { id: number }).id), new File(Paths.cache, `recognition-${Date.now()}-${(item as { id: number }).id}`)));
          return { name: item.file_name, mime_type: item.content_type, data: await file.base64() };
        } finally { if (temporary?.exists) temporary.delete(); }
      }));
      const requestTime = new Date();
      const result = await requestQuickEntry(token, { kind, text, files: encoded, local_now: toLocalOffsetString(requestTime), signal: controller.signal });
      if (alive.current) {
        const recognized = recognizedEntries(result);
        const hasResult = recognized.some(item => [item.title, item.time, item.start_time, item.end_time, item.notes, item.place_name, item.address].some(value => typeof value === 'string' && value.trim()));
        if (!hasResult) { Alert.alert(kind === 'event' ? '未识别到日程' : '未识别到待办'); return; }
        const pending = files.filter(file => file.id === undefined);
        const accepted = pending.length ? await onAdd(pending.map(file => file.picked)) : [];
        const uploaded: AttachmentItem[] = accepted.map(({ picked, id }) => ({ id, file_name: picked.name, content_type: picked.mimeType, size_bytes: picked.size, image: picked.mimeType.startsWith('image/'), url: null, created_at: new Date().toISOString() }));
        if (!alive.current || accepted.length !== pending.length) {
          for (const item of uploaded) onRemove(item);
          if (alive.current) Alert.alert('附件添加失败', '请重试识别');
          return;
        }
        if (accepted.length) setFiles(current => current.map(file => {
          const match = accepted.find(item => item.picked === file.picked);
          return match ? { ...file, id: match.id } : file;
        }));
        const knownIds = new Set(attachmentsRef.current.filter(item => !isPendingAttachment(item)).map(item => (item as AttachmentItem).id));
        const finalAttachments: DraftAttachment[] = [...attachmentsRef.current, ...uploaded.filter(item => !knownIds.has(item.id))];
        discardAttachments(drafts.flatMap(draft => draft.attachments ?? []));
        const entries = recognized.map(item => {
          const entry = kind === 'event' ? recognizedEventEntry(item) : item;
          const range = recognizedTimeRange(entry);
          return { ...entry, time: entry.time || range.start || range.end || (recognized.length === 1 ? quickEntryTomorrowFallback(text, requestTime, encoded.length > 0) : '') };
        });
        const hasMoreResults = result.has_more === true;
        setHasMore(hasMoreResults);
        if (kind === 'event' && entries.length === 1 && !hasMoreResults) {
          setDrafts([]);
          onApply(entries[0]);
        } else {
          setDrafts(kind === 'event' ? entries.map(entry => ({ ...entry, sourceAttachments: [...finalAttachments] })) : entries);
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
    const dialog = reviewDialog.current ?? Alert;
    if (!token || !onBatchSaved || batchInFlight.current) return;
    batchInFlight.current = true; setWorking(true); setBatchError('');
    if (!pendingBatch.current) {
      const copyIds: number[] = [];
      const temporaryFiles: File[] = [];
      try {
        const events = eventBatchPayload(drafts);
        const sources = new Map<string, PickedAttachment>();
        let downloadSequence = 0;
        const resolveSource = async (item: DraftAttachment): Promise<PickedAttachment> => {
          const key = attachmentDraftKey(item);
          const existing = sources.get(key);
          if (existing) return existing;
          const picked = isPendingAttachment(item) ? { uri: item.uri, name: item.file_name, mimeType: item.content_type, size: item.size_bytes } : files.find(file => file.id === item.id)?.picked;
          if (picked) { sources.set(key, picked); return picked; }
          if (isPendingAttachment(item)) throw new Error('附件暂时无法读取');
          const temporary = await File.downloadFileAsync(await refreshAttachmentUrl(token, item.id), new File(Paths.cache, `quickentry-copy-${Date.now()}-${downloadSequence++}`));
          temporaryFiles.push(temporary);
          const result = { uri: temporary.uri, name: item.file_name, mimeType: item.content_type, size: item.size_bytes };
          sources.set(key, result);
          return result;
        };
        copyIds.push(...await prepareBatchAttachmentCopies(drafts, events, resolveSource, picked => uploadPickedAttachments(token, picked), ids => discardAttachments(ids.map(id => ({ id })))));
        const request_id = `batch_${Date.now()}_${Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('')}`;
        pendingBatch.current = { request_id, events, copyIds };
      } catch (error) {
        discardAttachments(copyIds.map(id => ({ id })));
        if (alive.current) { dialog.alert('请检查日程', error instanceof Error ? error.message : '请稍后重试'); setWorking(false); }
        batchInFlight.current = false;
        return;
      } finally {
        for (const file of temporaryFiles) { try { if (file.exists) file.delete(); } catch { /* cache cleanup is best effort */ } }
      }
    }
    let saved: EventItem[];
    try {
      const { request_id, events } = pendingBatch.current;
      saved = await saveEventBatch(token, request_id, events);
    } catch (error) {
      if (error instanceof ApiError && error.status > 0 && error.status < 500 && error.status !== 408 && error.status !== 429) {
        discardAttachments(pendingBatch.current.copyIds.map(id => ({ id })));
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
    else if (batchLocked) (reviewDialog.current ?? Alert).alert('添加结果尚未确认', '请重试以确认添加结果。');
    else {
      discardAttachments(drafts.flatMap(draft => draft.attachments ?? []));
      setDrafts([]);
      setHasMore(false);
      setBatchError('');
      setReviewOpen(false);
    }
  }
  const edited = editingIndex === null ? null : drafts[editingIndex];
  const displayedText = voice.transcript ? appendVoiceTranscript(text, voice.transcript) : text;
  return <View style={s.card}>
    <View style={s.editor}>
      <TextInput value={displayedText} onChangeText={value => { discardAttachments(drafts.flatMap(draft => draft.attachments ?? [])); setText(value); setDrafts([]); }} placeholder={kind === 'event' ? '粘贴文字，识别日程名称、时间和地点' : '粘贴文字，识别待办名称、时间和地点'} placeholderTextColor={themeTokens.textPlaceholderAlt} multiline editable={!working && !voiceBusy && !batchLocked} maxLength={15000} style={s.input} textAlignVertical="top" />
      {recognitionAttachments.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.attachmentCards}>{recognitionAttachments.map(item => {
        const uri = isPendingAttachment(item) ? item.uri : files.find(file => file.id === item.id)?.picked.uri ?? item.url;
        return <View key={attachmentDraftKey(item)} style={s.attachmentCard}>
          {item.image && uri ? <Image source={{ uri }} style={s.attachmentCardImage} /> : <View style={s.attachmentCardIcon}><MaterialDesignIcons name={attachmentIconName(item.content_type, item.file_name)} size={26} color={themeTokens.textSecondaryMid} /></View>}
          <Text numberOfLines={1} style={s.attachmentCardName}>{item.file_name}</Text>
          <Pressable disabled={working || busy || batchLocked || voiceBusy} onPress={() => { if (!isPendingAttachment(item)) onRemove(item); const key = attachmentDraftKey(item); setFiles(current => current.filter(file => isPendingAttachment(item) ? attachmentDraftKey(file.pending) !== key : file.id !== item.id)); }} accessibilityRole="button" accessibilityLabel={`移除附件 ${item.file_name}`} hitSlop={6} style={s.attachmentCardRemove}><MaterialDesignIcons name="close" size={15} color={themeTokens.textDarkMuted} /></Pressable>
        </View>;
      })}</ScrollView>}
      <View style={s.toolbar}><View style={s.actions}>
        <View {...(voiceResponder.current?.panHandlers ?? {})} style={[s.action, voice.phase === 'recording' && s.recordingAction, voiceControlsRef.current.disabled && s.disabled]} accessible accessibilityRole="button" accessibilityLabel="按住语音输入，实时转文字">
          <MaterialDesignIcons name={voice.phase === 'recording' ? 'microphone' : 'microphone-outline'} size={17} color={voice.phase === 'recording' ? themeTokens.dangerMuted : themeTokens.textDarkMuted} />
          <Text style={[s.actionText, voice.phase === 'recording' && s.recording]}>{voice.phase === 'connecting' ? '连接中…' : voice.phase === 'recording' ? (cancelArmed ? '松开取消' : '松开发送') : voice.phase === 'finishing' ? '识别中…' : '按住说话'}</Text>
        </View>
        <Pressable onPress={() => setImageChoiceOpen(true)} disabled={working || busy || batchLocked || voiceBusy} style={s.action} accessibilityRole="button" accessibilityLabel="拍照识别"><MaterialDesignIcons name="camera-outline" size={17} color={themeTokens.textDarkMuted} /><Text style={s.actionText}>拍照</Text></Pressable>
        <Pressable onPress={() => void choose('file')} disabled={working || busy || batchLocked || voiceBusy} style={s.action} accessibilityRole="button" accessibilityLabel="添加文件"><MaterialDesignIcons name="paperclip" size={17} color={themeTokens.textDarkMuted} /><Text style={s.actionText}>文件</Text></Pressable>
      </View><Pressable onPress={() => void recognize()} disabled={working || busy || voiceBusy || batchLocked} accessibilityRole="button" style={({ pressed }) => [s.recognize, (working || busy || voiceBusy || batchLocked) && s.disabled, pressed && s.pressed]}><Text style={s.recognizeText}>{working ? '处理中…' : '识别'}</Text></Pressable></View>
      {voiceBusy && <View style={s.voiceStatus}>
        <View style={s.voiceStatusRow}>
          <Text style={[s.voiceStatusText, cancelArmed && s.recording]}>{voice.phase === 'connecting' ? '正在连接实时语音…' : voice.phase === 'finishing' ? '正在确认识别结果…' : cancelArmed ? '松开取消，滑回继续' : '正在听，实时转文字'}</Text>
          <View style={s.voiceMeter} accessibilityLabel="语音音量">{[0, 1, 2, 3, 4].map(bar => <View key={bar} style={[s.voiceBar, { height: 4 + Math.round(voice.level * 18 * (bar % 2 === 0 ? 1 : 0.66)) }]} />)}</View>
        </View>
        {voice.transcript ? <Text style={s.voiceLiveHint}>松手后确认文字</Text> : null}
      </View>}
    </View>
    {kind === 'todo' && drafts.map((draft, index) => {
      const fields = [['名称', draft.title], ['时间', draft.time], ['备注', draft.notes], ['地点', draft.place_name], ['详细地址', draft.address]].filter(([, value]) => !!value);
      return <View key={index} style={s.preview}>
        <View style={s.previewHeader}><Text style={s.previewTitle}>识别结果</Text><Text style={s.previewBadge}>待确认</Text></View>
        {fields.length ? fields.map(([label, value]) => <View key={label} style={s.previewRow}><Text style={s.previewLabel}>{label}</Text><Text style={s.previewValue}>{value}</Text></View>) : <Text style={s.empty}>暂无识别结果</Text>}
        {kind === 'todo' && !!draft.place_name && <Text style={s.notice}>地点请在下方地图中选择。</Text>}
        {kind === 'todo' && !!draft.notes && <Text style={s.notice}>待办不支持备注，已忽略识别出的备注。</Text>}
        {!!fields.length && <Pressable onPress={() => { onApply(draft); setDrafts(current => current.filter((_, itemIndex) => itemIndex !== index)); }} accessibilityRole="button" style={s.apply}><Text style={s.applyText}>填入表单</Text><MaterialDesignIcons name="arrow-right" size={17} color={themeTokens.inkSoft2} /></Pressable>}
      </View>;
    })}
    <Modal visible={imageChoiceOpen} transparent animationType="fade" onRequestClose={() => setImageChoiceOpen(false)}>
      <View style={appStyles.promptBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setImageChoiceOpen(false)} accessibilityRole="button" accessibilityLabel="关闭" />
        <View style={[appStyles.promptCard, s.imageChoiceCard]} accessibilityViewIsModal>
          <Text style={appStyles.promptTitle}>选择图片</Text>
          {([{ label: '相册', icon: 'image-outline', source: 'image' }, { label: '拍照', icon: 'camera-outline', source: 'camera' }] as const).map((option, index) => <Pressable key={option.source} accessibilityRole="button" accessibilityLabel={option.label} onPress={() => { setImageChoiceOpen(false); setTimeout(() => { if (alive.current) void choose(option.source); }, Platform.OS === 'ios' ? 300 : 0); }} style={[s.imageChoiceRow, index === 1 && s.imageChoiceLast]}>
            <MaterialDesignIcons name={option.icon} size={21} color={themeTokens.textDarkMuted} /><Text style={s.imageChoiceText}>{option.label}</Text><MaterialDesignIcons name="chevron-right" size={21} color={themeTokens.textFaint} />
          </Pressable>)}
        </View>
      </View>
    </Modal>
    <Modal visible={reviewOpen} animationType="slide" onRequestClose={() => { if (!working && !editBusy) { closeReview(); } }}>
      <AppDialogProvider><AppDialogBridge target={reviewDialog}><SafeAreaView style={s.reviewScreen}>
        <View style={s.reviewHeader}><Pressable disabled={working || editBusy} onPress={closeReview} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color={inkStrong} /></Pressable><Text style={s.reviewHeading}>{edited ? '编辑日程' : selecting ? '选择日程' : '确认日程'}</Text><View style={{ width: 27 }} /></View>
        {edited && editingIndex !== null ? <BatchEventEditor key={editingIndex} value={edited} token={token} onChange={patch => setDrafts(current => current.map((item, index) => index === editingIndex ? { ...item, ...patch } : item))} onDone={finishEditing} onBusyChange={setEditBusy} /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.reviewContent}>
            {drafts.map((item, index) => <View key={index} style={s.reviewListCard}>
              <Pressable disabled={working || batchLocked} onPress={() => { if (selecting) toggleDraftSelection(index); else { editBaseline.current = item; setEditingIndex(index); } }} onLongPress={() => { if (!selecting) { setSelecting(true); setSelectedDrafts(new Set([index])); } }} accessibilityRole="button" accessibilityLabel={`${selecting ? "选择" : "编辑"}日程 ${item.title || index + 1}`} accessibilityState={selecting ? { selected: selectedDrafts.has(index) } : undefined} style={s.reviewItem}>
                <View style={s.reviewIcon}><MaterialDesignIcons name="calendar-blank-outline" size={20} color={themeTokens.textDarkMuted} /></View>
                <View style={s.reviewDetails}><Text style={s.reviewTitle} numberOfLines={2}>{item.title || '未命名日程'}</Text><Text style={s.reviewMeta} numberOfLines={1}>{recognizedTimeLabel(item) || '日期和时间待选择'}{item.place_name ? ` · ${item.place_name}` : ''}</Text></View>
                <MaterialDesignIcons name={selecting ? (selectedDrafts.has(index) ? "checkbox-marked" : "checkbox-blank-outline") : "chevron-right"} size={20} color={selecting && selectedDrafts.has(index) ? themeTokens.inkStrong : themeTokens.textDisabledLight} />
              </Pressable>
            </View>)}
            {hasMore && <Text style={s.notice}>仅显示前 20 条，其余请分批识别。</Text>}
            {!!batchError && <Text style={s.reviewError}>{batchError}{batchLocked ? '，请重试确认结果；重复请求不会重复添加' : ''}</Text>}
        </ScrollView>}
        {!edited && <View style={s.reviewFooter}>{selecting ? <Pressable disabled={selectedDrafts.size === 0} onPress={() => { discardAttachments(drafts.flatMap((draft, index) => selectedDrafts.has(index) ? (draft.attachments ?? []) : [])); setDrafts(current => current.filter((_, index) => !selectedDrafts.has(index))); leaveSelection(); }} style={[s.reviewPrimary, selectedDrafts.size === 0 && s.disabled]} accessibilityRole="button"><Text style={s.reviewPrimaryText}>删除</Text></Pressable> : <Pressable disabled={working || drafts.length === 0} onPress={() => void saveBatch()} style={[s.reviewPrimary, (working || drafts.length === 0) && s.disabled]} accessibilityRole="button"><Text style={s.reviewPrimaryText}>{working ? '添加中…' : batchLocked ? '重试' : '确认添加'}</Text></Pressable>}</View>}
      </SafeAreaView></AppDialogBridge></AppDialogProvider>
    </Modal>
  </View>;
}
const s = StyleSheet.create({
  imageChoiceCard: { paddingVertical: 14 },
  imageChoiceRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: themeTokens.borderSoftAlt }, imageChoiceLast: { borderBottomWidth: 0 }, imageChoiceText: { flex: 1, fontSize: 15, color: inkStrong, fontWeight: '500' },
  reviewScreen: { flex: 1, backgroundColor: themeTokens.surfaceMutedAlt, paddingTop: Platform.OS === 'android' ? 30 : 0 },
  reviewHeader: { height: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, reviewHeading: { fontSize: 17, fontWeight: '700', color: inkStrong },
  reviewContent: { padding: 16, gap: 10, flexGrow: 1 }, reviewCard: { backgroundColor: surface, borderRadius: 16, padding: 15 }, reviewListCard: { backgroundColor: surface, borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }, reviewItem: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 76, paddingVertical: 12 }, reviewIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: themeTokens.surfaceMutedAlt2, alignItems: 'center', justifyContent: 'center' }, reviewDetails: { flex: 1, marginLeft: 12, marginRight: 6 }, reviewTitle: { fontSize: 15, fontWeight: '600', color: inkStrong }, reviewMeta: { fontSize: 12, color: themeTokens.textSecondaryGray, marginTop: 6 }, reviewDelete: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 2 }, reviewError: { color: danger, fontSize: 13 },
  reviewInput: { minHeight: 46, borderRadius: 12, paddingHorizontal: 13, marginBottom: 10, backgroundColor: themeTokens.surfaceMuted, color: inkStrong, fontSize: 14 }, dateRow: { flexDirection: 'row', gap: 10, marginBottom: 10 }, dateButton: { flex: 1, minHeight: 56, borderRadius: 12, padding: 10, backgroundColor: themeTokens.surfaceMuted }, dateCaption: { color: themeTokens.textGray888, fontSize: 11 }, dateValue: { color: inkStrong, fontSize: 14, marginTop: 4 }, reviewFooter: { padding: 16, backgroundColor: surface }, reviewPrimary: { minHeight: 46, borderRadius: 12, backgroundColor: inkStrong, alignItems: 'center', justifyContent: 'center' }, reviewPrimaryText: { color: surface, fontSize: 14, fontWeight: '700' },
  card: { borderRadius: 12, padding: 0, backgroundColor: surface, marginBottom: 18 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  mark: { width: 38, height: 38, borderRadius: 13, backgroundColor: themeTokens.line, alignItems: 'center', justifyContent: 'center' },
  headingGroup: { flex: 1, marginLeft: 10 }, heading: { fontSize: 16, fontWeight: '700', color: themeTokens.ink }, subheading: { fontSize: 11, marginTop: 3, color: themeTokens.textSecondarySoft },
  attachmentCount: { color: themeTokens.textSecondarySoft, fontSize: 11, fontWeight: '600' },
  editor: { backgroundColor: surface, borderRadius: 15, paddingHorizontal: 13, paddingTop: 3 },
  input: { minHeight: 82, paddingTop: 12, paddingBottom: 8, fontSize: 15, lineHeight: 22, color: inkStrong },
  attachmentCards: { gap: 8, paddingVertical: 8 }, attachmentCard: { width: 88, borderRadius: 9, backgroundColor: themeTokens.surfaceMutedAlt2, alignItems: 'center', padding: 8 }, attachmentCardImage: { width: 56, height: 56, borderRadius: 6, backgroundColor: themeTokens.borderSoftAlt2 }, attachmentCardIcon: { width: 56, height: 56, borderRadius: 6, backgroundColor: themeTokens.borderSoftAlt2, alignItems: 'center', justifyContent: 'center' }, attachmentCardName: { width: '100%', color: themeTokens.textDarkMuted, fontSize: 11, marginTop: 5, textAlign: 'center' }, attachmentCardRemove: { position: 'absolute', top: 2, right: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: surface, alignItems: 'center', justifyContent: 'center' },
  toolbar: { paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }, actions: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 32, paddingHorizontal: 6, backgroundColor: themeTokens.surfaceMutedAlt, borderRadius: 4 }, recordingAction: { backgroundColor: themeTokens.surfaceMutedAlt2 }, actionText: { color: themeTokens.textDarkMuted, fontSize: 12, fontWeight: '600' }, recording: { color: themeTokens.dangerMuted }, voiceStatus: { paddingHorizontal: 10, paddingVertical: 8, marginBottom: 8, backgroundColor: themeTokens.surfaceMutedAlt, borderRadius: 8 }, voiceStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, voiceStatusText: { flex: 1, fontSize: 12, fontWeight: '600', color: themeTokens.textDarkMuted }, voiceMeter: { height: 24, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }, voiceBar: { width: 3, borderRadius: 2, backgroundColor: themeTokens.dangerBright2 }, voiceLiveHint: { marginTop: 5, fontSize: 11, color: themeTokens.textSecondarySoft },
  recognize: { backgroundColor: themeTokens.dangerBright2, borderRadius: 5, paddingHorizontal: 17, minHeight: 32, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' }, recognizeText: { color: surface, fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.5 }, pressed: { opacity: 0.8 },
  preview: { marginTop: 14, backgroundColor: surface, borderRadius: 15, padding: 14 }, previewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }, previewTitle: { color: themeTokens.ink, fontSize: 14, fontWeight: '700' }, previewBadge: { color: themeTokens.textLabelMuted, fontSize: 11 },
  previewRow: { flexDirection: 'row', paddingTop: 9, gap: 10 }, previewLabel: { color: themeTokens.textTertiaryGray, fontSize: 12, width: 48 }, previewValue: { flex: 1, color: themeTokens.inkSoft, fontSize: 13, lineHeight: 19 }, empty: { color: themeTokens.textTertiaryGray, fontSize: 13, paddingVertical: 9 }, notice: { color: themeTokens.textSecondaryMid, fontSize: 12, lineHeight: 18, marginTop: 8 },
  apply: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 13 }, applyText: { color: themeTokens.inkSoft2, fontSize: 13, fontWeight: '700' },
});
