import { useEffect, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { PickedPlace } from '../../shared/components/MapPicker';
import type { PlaceResult } from '../../shared/components/PlaceSearch';
import { addDays, dateFromKey, dateKey, eventAnchor, localInput, positiveIntegerInput, toLocalOffsetString } from './schedule';
import { removeSystemCalendarEvent, syncEventToSystemCalendar } from './systemCalendar';
import type { AttachmentItem, EventItem, Recurrence } from '../../shared/models/api';
import { api, ApiError } from '../../shared/services/api';
import { EVENT_NOTES_MAX_LENGTH } from '../../shared/domain/limits';
import { mergeIfUnchanged, validRecognitionTime } from '../../shared/domain/recognitionDraft';
import type { RecognitionPrefill } from '../../shared/domain/recognitionDraft';
import { attachmentIds } from '../../shared/domain/attachments';
import { useAttachmentDraft } from '../attachments/useAttachmentDraft';

type PickerTarget = 'startDate' | 'startTime' | 'endDate' | 'endTime' | 'recurrenceEnd';

export function useEventController(token: string | null, events: EventItem[], selected: Date, load: (token: string) => Promise<void>) {
  const Alert = useAppDialog();
  const [bulkSelecting, setBulkSelecting] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<Set<number>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [editor, setEditor] = useState(false); const [editing, setEditing] = useState<EventItem | null>(null);
  const [eventSaving, setEventSaving] = useState(false);
  const eventSavePending = useRef(false);
  const [title, setTitle] = useState(''); const [startAt, setStartAt] = useState(localInput()); const [endAt, setEndAt] = useState(''); const [notes, setNotes] = useState('');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null); const [pickerValue, setPickerValue] = useState(new Date());
  const [place, setPlace] = useState<PickedPlace | null>(null); const [placeText, setPlaceText] = useState(''); const [placeResults, setPlaceResults] = useState<PlaceResult[]>([]); const [placeSearchOpen, setPlaceSearchOpen] = useState(false); const [placeSearchError, setPlaceSearchError] = useState(false); const [placeSearching, setPlaceSearching] = useState(false); const [placeSearchComplete, setPlaceSearchComplete] = useState(false); const [manualAddress, setManualAddress] = useState(''); const [mapVisible, setMapVisible] = useState(false);
  const [repeat, setRepeat] = useState(false); const [repeatEvery, setRepeatEvery] = useState('1'); const [repeatUnit, setRepeatUnit] = useState<Recurrence['unit']>('week');
  const [endType, setEndType] = useState<Recurrence['end_type']>('date'); const [endValue, setEndValue] = useState(() => dateKey(addDays(new Date(), 7)));
  const [reminderOn, setReminderOn] = useState(false);
  const [reminderAhead, setReminderAhead] = useState(false);
  const [reminderMinutes, setReminderMinutes] = useState('10');
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const draftSession = useRef(0);
  const draftBaseline = useRef<{ title: string; startAt: string; notes: string } | null>(null);
  const { attachments, attachmentBusy, attachmentProgress, addAttachments, addQuickAttachments, addSharedAttachment, removeAttachment, resolvePendingAttachments, resetAttachments } = useAttachmentDraft(token, editing?.attachments);

  useEffect(() => {
    if (!editor) {
      draftSession.current += 1;
      draftBaseline.current = null;
    }
  }, [editor]);

  function openDateTimePicker(target: PickerTarget) {
    const anchor = startAt ? new Date(startAt) : endAt ? new Date(endAt) : new Date();
    const value = target === 'startDate' || target === 'startTime'
      ? (startAt ? new Date(startAt) : anchor)
      : target === 'endDate' || target === 'endTime'
        ? (endAt ? new Date(endAt) : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), anchor.getHours() + 1, anchor.getMinutes()))
        : dateFromKey(endValue) || addDays(anchor, 7);
    setPickerTarget(target); setPickerValue(value);
  }
  function applyPickerValue(value: Date) {
    if (pickerTarget === 'startDate' || pickerTarget === 'startTime') {
      setStartAt(localInput(value));
      if (endType === 'date' && endValue < dateKey(value)) setEndValue(dateKey(addDays(value, 7)));
    } else if (pickerTarget === 'endDate' || pickerTarget === 'endTime') {
      setEndAt(localInput(value));
    } else if (pickerTarget === 'recurrenceEnd') {
      setEndValue(dateKey(value));
    }
  }
  function toggleStartTime() {
    if (startAt) { setStartAt(''); return; }
    const suggested = endAt ? new Date(endAt) : new Date();
    if (endAt) suggested.setMinutes(suggested.getMinutes() - 60);
    setStartAt(localInput(suggested));
  }
  function toggleEndTime() {
    if (endAt) { setEndAt(''); return; }
    const suggested = startAt ? new Date(startAt) : new Date();
    suggested.setMinutes(suggested.getMinutes() + 60);
    setEndAt(localInput(suggested));
  }
  function chooseRecurrenceEndType(type: 'date' | 'count') {
    setEndType(type);
    const anchor = startAt ? new Date(startAt) : endAt ? new Date(endAt) : new Date();
    setEndValue(type === 'date' ? dateKey(addDays(anchor, 7)) : '10');
  }
  async function saveEvent() {
    if (!token || eventSavePending.current) return;
    if (attachmentBusy) { Alert.alert('附件仍在上传，请稍后保存'); return; }
    if (notes.length > EVENT_NOTES_MAX_LENGTH) { Alert.alert('备注过长', `备注最多 ${EVENT_NOTES_MAX_LENGTH} 个字符，请精简后再保存。`); return; }
    // 逐项校验并指出具体缺项：地点同样是必填（服务端要求 place_name 与经纬度），
    // 统一提示“请填写标有红色 * 的必填项”会让只填了名称和时间的用户无从下手。
    if (!title.trim()) { Alert.alert('请填写日程名称'); return; }
    if (!startAt && !endAt) { Alert.alert('开始或结束时间至少填写一项'); return; }
    if (startAt && !Number.isFinite(new Date(startAt).getTime())) { Alert.alert('开始时间无效，请重新选择'); return; }
    if (endAt && !Number.isFinite(new Date(endAt).getTime())) { Alert.alert('结束时间无效，请重新选择'); return; }
    if (startAt && endAt && new Date(endAt).getTime() < new Date(startAt).getTime()) { Alert.alert('结束时间不能早于开始时间'); return; }
    if (repeat && !repeatEvery.trim()) { Alert.alert('请填写重复间隔'); return; }
    if (repeat && endType === 'count' && !endValue.trim()) { Alert.alert('请填写重复次数'); return; }
    if (reminderOn && reminderAhead && !reminderMinutes.trim()) { Alert.alert('请填写提醒分钟数'); return; }
    const interval = positiveIntegerInput(repeatEvery, 10000);
    const count = positiveIntegerInput(endValue, 10000);
    const minutes = positiveIntegerInput(reminderMinutes, 525600);
    if (repeat && interval === null) { Alert.alert('重复间隔需为 1–10000 的整数'); return; }
    if (repeat && endType === 'count' && count === null) { Alert.alert('重复次数需为 1–10000 的整数'); return; }
    if (reminderOn && reminderAhead && minutes === null) { Alert.alert('提醒分钟数需为 1–525600 的整数'); return; }
    const recurrence: Recurrence | null = repeat ? { interval: interval!, unit: repeatUnit, end_type: endType === 'date' ? 'date' : 'count', end_value: endType === 'date' ? endValue : count! } : null;
    // 用设备时区偏移（而不是 UTC）发送开始时间：服务端按该偏移取本地日期校验重复日程结束日期。
    eventSavePending.current = true;
    setEventSaving(true);
    try {
      const readyAttachments = await resolvePendingAttachments();
      if (!readyAttachments) return;
      const body = { title: title.trim(), start_at: startAt ? toLocalOffsetString(new Date(startAt)) : null, end_at: endAt ? toLocalOffsetString(new Date(endAt)) : null, notes: notes.trim() || null, place_name: placeText.trim() || null, address: manualAddress.trim() || null, latitude: place?.latitude ?? null, longitude: place?.longitude ?? null, recurrence, reminder_minutes: !reminderOn ? null : (reminderAhead ? minutes : 0), attachment_ids: attachmentIds(readyAttachments) };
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
    Alert.alert('删除日程', `确定删除选中的日程吗？${hasRepeating ? '其中的重复日程会删除整条规则及所有日期。' : ''}`, [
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
    const initialStartAt = item ? (item.start_at ? localInput(new Date(item.start_at)) : '') : localInput(selectedDateTime);
    const initialEndAt = item?.end_at ? localInput(new Date(item.end_at)) : '';
    const initialAnchor = item ? eventAnchor(item) ?? selectedDateTime : selectedDateTime;
    setEditing(item || null); setTitle(item?.title || ''); setStartAt(initialStartAt); setEndAt(initialEndAt); setNotes(item?.notes || '');
    resetAttachments(item?.attachments ?? []);
    setPlaceText(item?.place_name || ''); setPlaceResults([]); setPlaceSearching(false); setPlaceSearchComplete(false); setPlaceSearchOpen(false);
    setPlace(item?.latitude != null && item.longitude != null ? { name: item.place_name || '地图所选位置', latitude: item.latitude, longitude: item.longitude } : null);
    const recurrence = item?.recurrence;
    setManualAddress(item?.address || ''); setRepeat(Boolean(recurrence)); setRepeatEvery(String(recurrence?.interval || 1)); setRepeatUnit(recurrence?.unit || 'week');
    setEndType(recurrence?.end_type === 'count' ? 'count' : 'date');
    setEndValue(recurrence?.end_type === 'date' ? String(recurrence.end_value) : recurrence?.end_type === 'count' ? String(recurrence.end_value || 10) : dateKey(addDays(initialAnchor, 7)));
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

  return { bulkSelecting, setBulkSelecting, selectedEventIds, setSelectedEventIds, bulkDeleting, setBulkDeleting, editor, setEditor, editing, setEditing, eventSaving, setEventSaving, title, setTitle, startAt, setStartAt, endAt, setEndAt, notes, setNotes, pickerTarget, setPickerTarget, pickerValue, setPickerValue, place, setPlace, placeText, setPlaceText, placeResults, setPlaceResults, placeSearchOpen, setPlaceSearchOpen, placeSearchError, setPlaceSearchError, placeSearching, setPlaceSearching, placeSearchComplete, setPlaceSearchComplete, manualAddress, setManualAddress, mapVisible, setMapVisible, repeat, setRepeat, repeatEvery, setRepeatEvery, repeatUnit, setRepeatUnit, endType, setEndType, endValue, setEndValue, reminderOn, setReminderOn, reminderAhead, setReminderAhead, reminderMinutes, setReminderMinutes, attachments, attachmentBusy, attachmentProgress, addAttachments, addQuickAttachments, addSharedAttachment, removeAttachment, openDateTimePicker, applyPickerValue, toggleStartTime, toggleEndTime, chooseRecurrenceEndType, saveEvent, startEventSelection, toggleEventSelection, cancelEventSelection, confirmBulkDelete, deleteEvent, openEditor, openDraftEditor, applyDraftEditorRecognition };
}
