import { useEffect, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { PickedPlace } from '../../shared/components/MapPicker';
import type { PlaceResult } from '../../shared/components/PlaceSearch';
import { addDays, dateFromKey, dateKey, localInput, positiveIntegerInput, toLocalOffsetString } from './schedule';
import { removeSystemCalendarEvent, syncEventToSystemCalendar } from './systemCalendar';
import type { AttachmentItem, EventItem, Recurrence } from '../../shared/models/api';
import { api, ApiError } from '../../shared/services/api';
import { EVENT_NOTES_MAX_LENGTH } from '../../shared/domain/limits';
import { mergeIfUnchanged, validRecognitionTime } from '../../shared/domain/recognitionDraft';
import type { RecognitionPrefill } from '../../shared/domain/recognitionDraft';
import {
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentIds,
  attachmentLimitMessage,
  createPendingAttachment,
  isPendingAttachment,
  remainingAttachmentSlots,
} from '../../shared/domain/attachments';
import type { DraftAttachment } from '../../shared/domain/attachments';
import type { PickedAttachment } from '../../shared/services/attachments';
import {
  attachmentErrorMessage,
  captureAttachmentPhoto,
  deleteUnboundAttachment,
  pickAttachmentDocuments,
  pickAttachmentImages,
  uploadPendingAttachments,
  uploadPickedAttachments,
} from '../../shared/services/attachments';

type PickerTarget = 'startDate' | 'startTime' | 'recurrenceEnd';

export function useEventController(token: string | null, events: EventItem[], selected: Date, load: (token: string) => Promise<void>) {
  const Alert = useAppDialog();
  const [bulkSelecting, setBulkSelecting] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<Set<number>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [editor, setEditor] = useState(false); const [editing, setEditing] = useState<EventItem | null>(null);
  const [eventSaving, setEventSaving] = useState(false);
  const eventSavePending = useRef(false);
  const [title, setTitle] = useState(''); const [startAt, setStartAt] = useState(localInput()); const [notes, setNotes] = useState('');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null); const [pickerValue, setPickerValue] = useState(new Date());
  const [place, setPlace] = useState<PickedPlace | null>(null); const [placeText, setPlaceText] = useState(''); const [placeResults, setPlaceResults] = useState<PlaceResult[]>([]); const [placeSearchOpen, setPlaceSearchOpen] = useState(false); const [placeSearchError, setPlaceSearchError] = useState(false); const [placeSearching, setPlaceSearching] = useState(false); const [placeSearchComplete, setPlaceSearchComplete] = useState(false); const [manualAddress, setManualAddress] = useState(''); const [mapVisible, setMapVisible] = useState(false);
  const [repeat, setRepeat] = useState(false); const [repeatEvery, setRepeatEvery] = useState('1'); const [repeatUnit, setRepeatUnit] = useState<Recurrence['unit']>('week');
  const [endType, setEndType] = useState<Recurrence['end_type']>('date'); const [endValue, setEndValue] = useState(() => dateKey(addDays(new Date(), 7)));
  const [reminderOn, setReminderOn] = useState(false);
  const [reminderAhead, setReminderAhead] = useState(false);
  const [reminderMinutes, setReminderMinutes] = useState('10');
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentProgress, setAttachmentProgress] = useState<string | null>(null);
  const attachmentBusyRef = useRef(false);
  const attachmentSession = useRef(0);
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const draftSession = useRef(0);
  const draftBaseline = useRef<{ title: string; startAt: string; notes: string } | null>(null);

  useEffect(() => {
    if (!editor) {
      draftSession.current += 1;
      draftBaseline.current = null;
    }
  }, [editor]);

  type AttachmentSource = 'images' | 'camera' | 'documents';
  async function addAttachments(source: AttachmentSource) {
    if (!token || attachmentBusyRef.current) return;
    const session = attachmentSession.current;
    if (attachments.length >= ATTACHMENT_MAX_COUNT) {
      Alert.alert('附件数量已达上限', attachmentLimitMessage());
      return;
    }
    try {
      const remaining = remainingAttachmentSlots(attachments.length);
      let picked: Awaited<ReturnType<typeof pickAttachmentImages>>;
      if (source === 'images') picked = await pickAttachmentImages(remaining);
      else if (source === 'documents') picked = await pickAttachmentDocuments(remaining);
      else {
        const photo = await captureAttachmentPhoto();
        picked = photo ? [photo] : [];
      }
      if (!picked.length) return;
      attachmentBusyRef.current = true;
      setAttachmentBusy(true);
      setAttachmentProgress(`上传中 0/${picked.length}`);
      const result = await uploadPickedAttachments(token, picked,
        (current, total) => setAttachmentProgress(`上传中 ${current}/${total}`));
      // 用户可能在上传期间取消并重新打开编辑页；丢弃旧会话的结果。
      if (session === attachmentSession.current) {
        setAttachments(current => [...current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
      }
      if (result.failures.length) {
        Alert.alert('部分附件上传失败', result.failures
          .map(item => `${item.name}：${item.message}`).join('\n'));
      }
    } catch (error) {
      Alert.alert('添加附件失败', attachmentErrorMessage(error));
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  /** 系统分享的截图先留在本地草稿，保存时再上传；断网也不会丢原图。 */
  function addSharedAttachment(picked: PickedAttachment) {
    const session = attachmentSession.current;
    const pending = createPendingAttachment(picked);
    setAttachments(current => session === attachmentSession.current && current.length < ATTACHMENT_MAX_COUNT
      ? [...current, pending].slice(0, ATTACHMENT_MAX_COUNT)
      : current);
  }

  /** 保存前补传本地附件；失败会保留原图并阻止关闭编辑页。 */
  async function resolvePendingAttachments(session: number): Promise<DraftAttachment[] | null> {
    if (!token || !attachments.some(isPendingAttachment)) return attachments;
    const pendingCount = attachments.filter(isPendingAttachment).length;
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    setAttachmentProgress(`上传附件 0/${pendingCount}`);
    try {
      const result = await uploadPendingAttachments(token, attachments,
        (current, total) => setAttachmentProgress(`上传附件 ${current}/${total}`));
      if (session !== attachmentSession.current) return null;
      setAttachments(result.attachments);
      if (!result.complete) {
        Alert.alert('附件上传失败', `${result.failures
          .map(item => `${item.name}：${item.message}`).join('\n')}\n\n原图已保留为本地附件，请联网后重试保存。`);
        return null;
      }
      return result.attachments;
    } catch (error) {
      if (session === attachmentSession.current) Alert.alert('附件上传失败', `${attachmentErrorMessage(error)}\n\n原图已保留，请稍后重试保存。`);
      return null;
    } finally {
      attachmentBusyRef.current = false;
      if (session === attachmentSession.current) {
        setAttachmentBusy(false);
        setAttachmentProgress(null);
      }
    }
  }

  async function addQuickAttachments(picked: PickedAttachment[]): Promise<{ picked: PickedAttachment; id: number }[]> {
    if (!token || attachmentBusyRef.current || !picked.length) return [];
    const session = attachmentSession.current;
    const selected = picked.slice(0, remainingAttachmentSlots(attachments.length));
    if (!selected.length) { Alert.alert('附件数量已达上限', attachmentLimitMessage()); return []; }
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    try {
      const accepted: { picked: PickedAttachment; id: number }[] = [];
      for (let i = 0; i < selected.length; i += 1) {
        setAttachmentProgress(`上传中 ${i + 1}/${selected.length}`);
        const result = await uploadPickedAttachments(token, [selected[i]]);
        if (session !== attachmentSession.current) {
          for (const item of result.added) void deleteUnboundAttachment(token, item.id);
          break;
        }
        setAttachments(current => [...current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
        if (result.added.length) accepted.push({ picked: selected[i], id: result.added[0].id });
        if (result.failures.length) Alert.alert('附件上传失败', `${selected[i].name}：${result.failures[0].message}`);
      }
      return accepted;
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  function removeAttachment(item: DraftAttachment) {
    setAttachments(current => current.filter(existing => attachmentDraftKey(existing) !== attachmentDraftKey(item)));
    if (isPendingAttachment(item)) return;
    const alreadySaved = (editing?.attachments ?? []).some(existing => existing.id === item.id);
    if (token && !alreadySaved) void deleteUnboundAttachment(token, item.id);
  }

  function openDateTimePicker(target: PickerTarget) {
    const value = target === 'startDate' || target === 'startTime'
      ? new Date(startAt)
      : dateFromKey(endValue) || addDays(new Date(startAt), 7);
    setPickerTarget(target); setPickerValue(value);
  }
  function applyPickerValue(value: Date) {
    if (pickerTarget === 'startDate' || pickerTarget === 'startTime') {
      setStartAt(localInput(value));
      if (endType === 'date' && endValue < dateKey(value)) setEndValue(dateKey(addDays(value, 7)));
    } else if (pickerTarget === 'recurrenceEnd') {
      setEndValue(dateKey(value));
    }
  }
  function chooseRecurrenceEndType(type: 'date' | 'count') {
    setEndType(type);
    setEndValue(type === 'date' ? dateKey(addDays(new Date(startAt), 7)) : '10');
  }
  async function saveEvent() {
    if (!token || eventSavePending.current) return;
    if (attachmentBusyRef.current) { Alert.alert('附件仍在上传', '请等待附件上传完成后再保存。'); return; }
    if (notes.length > EVENT_NOTES_MAX_LENGTH) { Alert.alert('备注过长', `备注最多 ${EVENT_NOTES_MAX_LENGTH} 个字符，请精简后再保存。`); return; }
    // 逐项校验并指出具体缺项：地点同样是必填（服务端要求 place_name 与经纬度），
    // 统一提示“请填写标有红色 * 的必填项”会让只填了名称和时间的用户无从下手。
    if (!title.trim()) { Alert.alert('请填写日程名称', '日程名称为必填项。'); return; }
    if (!Number.isFinite(new Date(startAt).getTime())) { Alert.alert('请选择日期和时间', '日期和时间为必填项。'); return; }
    if (repeat && !repeatEvery.trim()) { Alert.alert('请填写重复间隔', '重复日程需要填写每隔几天/周/月/年重复。'); return; }
    if (repeat && endType === 'count' && !endValue.trim()) { Alert.alert('请填写重复次数', '按次数结束的重复日程需要填写次数。'); return; }
    if (reminderOn && reminderAhead && !reminderMinutes.trim()) { Alert.alert('请填写提醒分钟数', '提前提醒需要填写分钟数。'); return; }
    const interval = positiveIntegerInput(repeatEvery, 10000);
    const count = positiveIntegerInput(endValue, 10000);
    const minutes = positiveIntegerInput(reminderMinutes, 525600);
    if (repeat && interval === null) { Alert.alert('重复间隔无效', '请输入 1 到 10000 的整数。'); return; }
    if (repeat && endType === 'count' && count === null) { Alert.alert('重复次数无效', '请输入 1 到 10000 的整数。'); return; }
    if (reminderOn && reminderAhead && minutes === null) { Alert.alert('提醒分钟数无效', '请输入 1 到 525600 的整数。'); return; }
    const recurrence: Recurrence | null = repeat ? { interval: interval!, unit: repeatUnit, end_type: endType === 'date' ? 'date' : 'count', end_value: endType === 'date' ? endValue : count! } : null;
    // 用设备时区偏移（而不是 UTC）发送开始时间：服务端按该偏移取本地日期校验重复日程结束日期。
    const session = attachmentSession.current;
    eventSavePending.current = true;
    setEventSaving(true);
    try {
      const readyAttachments = await resolvePendingAttachments(session);
      if (!readyAttachments) return;
      const body = { title: title.trim(), start_at: toLocalOffsetString(new Date(startAt)), notes: notes.trim() || null, place_name: placeText.trim() || null, address: manualAddress.trim() || null, latitude: place?.latitude ?? null, longitude: place?.longitude ?? null, recurrence, reminder_minutes: !reminderOn ? null : (reminderAhead ? minutes : 0), attachment_ids: attachmentIds(readyAttachments) };
      let saved: EventItem;
      try { saved = editing ? await api<EventItem>(`/events/${editing.id}`, token, { method: 'PUT', body: JSON.stringify(body) }) : await api<EventItem>('/events', token, { method: 'POST', body: JSON.stringify(body) }); }
      catch (e) { Alert.alert('保存失败', e instanceof Error ? e.message : '请稍后重试'); return; }
      await syncEventToSystemCalendar(saved);
      editorRef.current = false;
      setEditor(false);
      if (reminderOn) {
        try {
          const current = await Notifications.getPermissionsAsync();
          if (!current.granted && !(await Notifications.requestPermissionsAsync()).granted) Alert.alert('提醒未开启', '日程已保存。允许系统通知后才能收到提醒。');
        } catch { Alert.alert('提醒未开启', '日程已保存，请检查系统通知设置。'); }
      }
      try { await load(token); } catch { Alert.alert('日程已保存', '列表暂未刷新，请稍后重新打开应用查看。'); }
    } finally { eventSavePending.current = false; setEventSaving(false); }
  }
  function startEventSelection(item: EventItem) {
    if (bulkDeleting) return;
    setBulkSelecting(true);
    setSelectedEventIds(new Set([item.id]));
  }
  function toggleEventSelection(id: number) {
    if (bulkDeleting) return;
    setSelectedEventIds(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }
  function cancelEventSelection() {
    if (bulkDeleting) return;
    setBulkSelecting(false); setSelectedEventIds(new Set());
  }
  function confirmBulkDelete() {
    if (!token || !selectedEventIds.size || bulkDeleting) return;
    const ids = [...selectedEventIds];
    const hasRepeating = events.some(event => selectedEventIds.has(event.id) && event.recurrence);
    Alert.alert('删除日程', `确定删除选中的 ${ids.length} 条日程吗？${hasRepeating ? '其中的重复日程会删除整条规则及所有日期。' : ''}`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => {
        setBulkDeleting(true);
        const failed: number[] = [];
        const deleted: number[] = [];
        for (let index = 0; index < ids.length; index += 4) {
          await Promise.all(ids.slice(index, index + 4).map(async id => {
            try { await api(`/events/${id}`, token, { method: 'DELETE' }); deleted.push(id); }
            catch (error) { if (error instanceof ApiError && error.status === 404) deleted.push(id); else failed.push(id); }
          }));
        }
        for (const id of deleted) await removeSystemCalendarEvent(id);
        let refreshed = true;
        try { await load(token); } catch { refreshed = false; }
        setSelectedEventIds(new Set(failed));
        if (!failed.length) setBulkSelecting(false);
        setBulkDeleting(false);
        if (failed.length) Alert.alert('部分日程未能删除', `已删除 ${ids.length - failed.length} 条，${failed.length} 条未删除。请检查网络后重试。${refreshed ? '' : '列表暂未刷新。'}`);
        else if (!refreshed) Alert.alert('日程已删除', '列表暂未刷新，请重新打开应用查看。');
      })(); } },
    ]);
  }
  function deleteEvent() {
    if (!editing || !token || eventSavePending.current) return;
    Alert.alert('删除日程', editing.recurrence ? '确定删除整个重复日程及其所有日期吗？' : '确定删除这个日程吗？', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => {
        try { await api(`/events/${editing.id}`, token, { method: 'DELETE' }); }
        catch (error) { Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后重试'); return; }
        await removeSystemCalendarEvent(editing.id);
        editorRef.current = false;
        setEditor(false);
        try { await load(token); } catch { Alert.alert('日程已删除', '列表暂未刷新，请稍后重新打开应用查看。'); }
      })(); } },
    ]);
  }
  function openEditor(item?: EventItem) {
    draftSession.current += 1;
    draftBaseline.current = null;
    editorRef.current = true;
    if (!item) { setReminderOn(false); setReminderAhead(false); setReminderMinutes('10'); }
    const entryTime = new Date();
    const selectedDateTime = new Date(selected);
    selectedDateTime.setHours(entryTime.getHours(), entryTime.getMinutes(), 0, 0);
    const initialStartAt = item ? localInput(new Date(item.start_at)) : localInput(selectedDateTime);
    setEditing(item || null); setTitle(item?.title || ''); setStartAt(initialStartAt); setNotes(item?.notes || '');
    attachmentSession.current += 1;
    setAttachments(item?.attachments ?? []); setAttachmentBusy(false); setAttachmentProgress(null); attachmentBusyRef.current = false;
    setPlaceText(item?.place_name || ''); setPlaceResults([]); setPlaceSearching(false); setPlaceSearchComplete(false); setPlaceSearchOpen(false);
    setPlace(item?.latitude != null && item.longitude != null ? { name: item.place_name || '地图所选位置', latitude: item.latitude, longitude: item.longitude } : null);
    const recurrence = item?.recurrence;
    setManualAddress(item?.address || ''); setRepeat(Boolean(recurrence)); setRepeatEvery(String(recurrence?.interval || 1)); setRepeatUnit(recurrence?.unit || 'week');
    setEndType(recurrence?.end_type === 'count' ? 'count' : 'date');
    setEndValue(recurrence?.end_type === 'date' ? String(recurrence.end_value) : recurrence?.end_type === 'count' ? String(recurrence.end_value || 10) : dateKey(addDays(new Date(initialStartAt), 7)));
    if (item?.reminder_minutes == null) { setReminderOn(false); setReminderAhead(false); setReminderMinutes('10'); }
    else { setReminderOn(true); setReminderAhead(item.reminder_minutes > 0); setReminderMinutes(item.reminder_minutes > 0 ? String(item.reminder_minutes) : '10'); }
    setEditor(true);
    return initialStartAt;
  }

  /** 打开新建日程并返回草稿会话号；异步识别只允许回填本次会话。 */
  function openDraftEditor(draft: RecognitionPrefill | null = null) {
    const initialStartAt = openEditor();
    const session = draftSession.current;
    draftBaseline.current = { title: '', startAt: initialStartAt, notes: '' };
    if (draft) applyDraftEditorRecognition(session, draft);
    return session;
  }

  /** 把识别结果安全预填到仍处于打开状态的日程草稿；返回会话是否还有效。 */
  function applyDraftEditorRecognition(session: number, draft: RecognitionPrefill | null | undefined): boolean {
    if (session !== draftSession.current || !editorRef.current) return false;
    const baseline = draftBaseline.current;
    if (!baseline) return false;
    if (!draft) return true;
    const recognizedTitle = draft.title?.trim().slice(0, 200);
    if (recognizedTitle) setTitle(current => mergeIfUnchanged(current, baseline.title, recognizedTitle));
    const recognizedTime = validRecognitionTime(draft.time);
    if (recognizedTime) setStartAt(current => mergeIfUnchanged(current, baseline.startAt, recognizedTime));
    const recognizedNotes = draft.notes?.trim().slice(0, EVENT_NOTES_MAX_LENGTH);
    if (recognizedNotes) setNotes(current => mergeIfUnchanged(current, baseline.notes, recognizedNotes));
    return true;
  }

  return { bulkSelecting, setBulkSelecting, selectedEventIds, setSelectedEventIds, bulkDeleting, setBulkDeleting, editor, setEditor, editing, setEditing, eventSaving, setEventSaving, title, setTitle, startAt, setStartAt, notes, setNotes, pickerTarget, setPickerTarget, pickerValue, setPickerValue, place, setPlace, placeText, setPlaceText, placeResults, setPlaceResults, placeSearchOpen, setPlaceSearchOpen, placeSearchError, setPlaceSearchError, placeSearching, setPlaceSearching, placeSearchComplete, setPlaceSearchComplete, manualAddress, setManualAddress, mapVisible, setMapVisible, repeat, setRepeat, repeatEvery, setRepeatEvery, repeatUnit, setRepeatUnit, endType, setEndType, endValue, setEndValue, reminderOn, setReminderOn, reminderAhead, setReminderAhead, reminderMinutes, setReminderMinutes, attachments, attachmentBusy, attachmentProgress, addAttachments, addQuickAttachments, addSharedAttachment, removeAttachment, openDateTimePicker, applyPickerValue, chooseRecurrenceEndType, saveEvent, startEventSelection, toggleEventSelection, cancelEventSelection, confirmBulkDelete, deleteEvent, openEditor, openDraftEditor, applyDraftEditorRecognition };
}
