import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { AttachmentField } from '../../shared/components/AttachmentField';
import { useAppDialog } from '../../shared/components/AppDialog';
import { KeyboardAwareScrollView } from '../../shared/components/KeyboardAwareScrollView';
import { attachmentIdsForUpdate, GROUP_ATTACHMENT_MAX_TOTAL_BYTES } from '../../shared/domain/attachments';
import { addDays, dateFromKey, dateKey, eventAnchor, formatChineseDate, positiveIntegerInput, toLocalOffsetString } from '../../shared/domain/schedule';
import type { GroupEventItem, GroupMember, GroupSummary, GroupTodoItem, Recurrence } from '../../shared/models/api';
import { styles } from '../../shared/styles/appStyles';
import { dangerBright, textTertiaryGray2 } from '../../shared/styles/theme';
import { useAttachmentDraft } from '../attachments/useAttachmentDraft';
import { GroupDateTimePickerSheet } from './GroupDateTimePickerSheet';
import { GroupModalSafeArea } from './GroupModalSafeArea';
import { GroupScreenModal } from './GroupScreenModal';
import type { GroupScreenModalHandle } from './GroupScreenModal';
import type { GroupEventDraft, GroupTodoDraft } from './groupService';
import { groupStyles as gs } from './groupStyles';

export type GroupContentEditorTarget =
  | { kind: 'event'; item?: GroupEventItem }
  | { kind: 'todo'; item?: GroupTodoItem };

type Props = {
  token: string | null;
  currentUserId: number | null;
  group: GroupSummary | null;
  members: GroupMember[];
  target: GroupContentEditorTarget | null;
  onClose: () => void;
  onSaveEvent: (draft: GroupEventDraft, scope: 'occurrence' | 'following' | 'series', occurrenceDate?: string) => Promise<unknown>;
  onSaveTodo: (draft: GroupTodoDraft) => Promise<unknown>;
};

type PickerTarget = 'startDate' | 'startTime' | 'endDate' | 'endTime' | 'dueDate' | 'dueTime' | 'repeatEnd';

function pickerValueOf(target: PickerTarget, start: Date | null, end: Date | null, due: Date | null, repeatEnd: Date) {
  if (target === 'startDate' || target === 'startTime') return start ?? new Date();
  if (target === 'endDate' || target === 'endTime') return end ?? new Date((start ?? new Date()).getTime() + 3_600_000);
  if (target === 'dueDate' || target === 'dueTime') return due ?? new Date(Date.now() + 86_400_000);
  return repeatEnd;
}

function withDatePart(base: Date, picked: Date) {
  const next = new Date(base);
  next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
  return next;
}

function withTimePart(base: Date, picked: Date) {
  const next = new Date(base);
  next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
  return next;
}

function clockLabel(value: Date | null, fallback: string) {
  return value ? value.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : fallback;
}

export function GroupContentEditor({ token, currentUserId, group, members, target, onClose, onSaveEvent, onSaveTodo }: Props) {
  const Alert = useAppDialog();
  const savingRef = useRef(false);
  const closingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [placeName, setPlaceName] = useState('');
  const [address, setAddress] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [repeatEvery, setRepeatEvery] = useState('1');
  const [repeatUnit, setRepeatUnit] = useState<Recurrence['unit']>('week');
  const [repeatEndType, setRepeatEndType] = useState<'date' | 'count'>('date');
  const [repeatEndValue, setRepeatEndValue] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [audienceMode, setAudienceMode] = useState<'all' | 'selected'>('all');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<number>>(() => new Set());
  const [memberPickerOpen, setMemberPickerOpen] = useState(false);
  const [resetCompletion, setResetCompletion] = useState(false);
  const [editScope, setEditScope] = useState<'occurrence' | 'following' | 'series'>('series');
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [pickerValue, setPickerValue] = useState(new Date());
  const editorModalRef = useRef<GroupScreenModalHandle>(null);
  const memberPickerRef = useRef<GroupScreenModalHandle>(null);

  const savedAttachments = target?.item?.attachments;
  const { attachments, attachmentBusy, attachmentProgress, addAttachments, removeAttachment, resolvePendingAttachments, resetAttachments } = useAttachmentDraft(token, savedAttachments, { maxTotalBytes: GROUP_ATTACHMENT_MAX_TOTAL_BYTES });
  const publisherId = target?.item?.publisher_id ?? currentUserId;
  const activeMembers = useMemo(
    () => members.filter(member => member.status === 'active' && (publisherId == null || member.user_id !== publisherId)),
    [members, publisherId],
  );
  const editingEvent = target?.kind === 'event' ? target.item : undefined;
  const editingTodo = target?.kind === 'todo' ? target.item : undefined;
  const targetKey = target
    ? `${target.kind}:${target.item?.id ?? 'new'}:${target.kind === 'event' ? target.item?.occurrence_date ?? '' : ''}`
    : '';

  useEffect(() => {
    closingRef.current = false;
    if (!target) {
      resetAttachments([]);
      return;
    }
    resetAttachments([...(target.item?.attachments ?? [])]);
    setTitle(target.item?.title ?? '');
    setNotes(editingEvent?.notes ?? '');
    setPlaceName(target.item?.place_name ?? '');
    setAddress(editingEvent?.address ?? '');
    const defaultStart = target.kind === 'event' && !editingEvent ? new Date() : null;
    if (defaultStart) defaultStart.setSeconds(0, 0);
    setStartDate(editingEvent?.start_at ? new Date(editingEvent.start_at) : defaultStart);
    setEndDate(editingEvent?.end_at ? new Date(editingEvent.end_at) : null);
    setDueDate(editingTodo?.due_at ? new Date(editingTodo.due_at) : null);
    const recurrence = editingEvent?.recurrence ?? null;
    const anchor = editingEvent ? eventAnchor(editingEvent) ?? new Date() : new Date();
    setRepeat(Boolean(recurrence));
    setRepeatEvery(String(recurrence?.interval ?? 1));
    setRepeatUnit(recurrence?.unit ?? 'week');
    setRepeatEndType(recurrence?.end_type === 'count' ? 'count' : 'date');
    setRepeatEndValue(recurrence?.end_type === 'date'
      ? String(recurrence.end_value)
      : recurrence?.end_type === 'count'
        ? String(recurrence.end_value ?? 10)
        : dateKey(addDays(anchor, 7)));
    setReminderMinutes(editingEvent ? editingEvent.default_reminder_minutes : null);
    setAudienceMode(target.item?.audience_mode === 'selected' ? 'selected' : 'all');
    setSelectedMemberIds(new Set((target.item?.member_ids ?? []).map(Number)
      .filter(id => publisherId == null || id !== publisherId)));
    setMemberPickerOpen(false);
    setResetCompletion(false);
    setEditScope('series');
    setPickerTarget(null);
  }, [publisherId, targetKey]);

  const openPicker = useCallback((next: PickerTarget) => {
    const repeatEndDate = repeatEndValue && /^\d{4}-\d{2}-\d{2}$/.test(repeatEndValue)
      ? new Date(`${repeatEndValue}T12:00:00`)
      : addDays(eventAnchor({ start_at: startDate ? toLocalOffsetString(startDate) : null, end_at: endDate ? toLocalOffsetString(endDate) : null }) ?? new Date(), 7);
    setPickerValue(pickerValueOf(next, startDate, endDate, dueDate, repeatEndDate));
    setPickerTarget(next);
  }, [dueDate, endDate, repeatEndValue, startDate]);

  const applyPicker = useCallback(() => {
    if (!pickerTarget) return;
    if (pickerTarget === 'startDate') setStartDate(current => withDatePart(current ?? new Date(), pickerValue));
    else if (pickerTarget === 'startTime') setStartDate(current => withTimePart(current ?? new Date(), pickerValue));
    else if (pickerTarget === 'endDate') setEndDate(current => withDatePart(current ?? new Date((startDate ?? new Date()).getTime() + 3_600_000), pickerValue));
    else if (pickerTarget === 'endTime') setEndDate(current => withTimePart(current ?? new Date((startDate ?? new Date()).getTime() + 3_600_000), pickerValue));
    else if (pickerTarget === 'dueDate') setDueDate(current => withDatePart(current ?? new Date(Date.now() + 86_400_000), pickerValue));
    else if (pickerTarget === 'dueTime') setDueDate(current => withTimePart(current ?? new Date(Date.now() + 86_400_000), pickerValue));
    else setRepeatEndValue(dateKey(pickerValue));
    setPickerTarget(null);
  }, [pickerTarget, pickerValue, startDate]);

  const closePicker = useCallback(() => setPickerTarget(null), []);
  const closeEditor = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    editorModalRef.current?.close();
  }, []);
  const closeMemberPicker = useCallback(() => memberPickerRef.current?.close(), []);

  if (!target || !group) return null;
  const editingRecurringEvent = Boolean(editingEvent?.recurring);
  const occurrenceOnly = editingRecurringEvent && editScope === 'occurrence';
  const repeatEndDate = dateFromKey(repeatEndValue);
  const repeatEndDateLabel = repeatEndDate ? formatChineseDate(repeatEndDate) : '请选择日期';

  function toggleStartDate() {
    if (startDate) { setStartDate(null); return; }
    const next = new Date();
    next.setSeconds(0, 0);
    setStartDate(next);
  }

  function toggleEndDate() {
    if (endDate) { setEndDate(null); return; }
    const next = startDate ? new Date(startDate.getTime() + 3_600_000) : new Date();
    next.setSeconds(0, 0);
    setEndDate(next);
  }

  function chooseRepeatEndType(next: 'date' | 'count') {
    setRepeatEndType(next);
    if (next === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(repeatEndValue)) {
      setRepeatEndValue(dateKey(addDays(startDate ?? endDate ?? new Date(), 7)));
    } else if (next === 'count' && !/^\d+$/.test(repeatEndValue)) {
      setRepeatEndValue('10');
    }
  }

  function toggleMember(userId: number) {
    setSelectedMemberIds(current => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId); else next.add(userId);
      return next;
    });
  }

  async function save() {
    if (savingRef.current || closingRef.current || !token || !target) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) { Alert.alert(target.kind === 'event' ? '请填写日程名称' : '请填写待办名称'); return; }
    if (attachmentBusy) { Alert.alert('附件仍在上传，请稍后保存'); return; }
    const selectedIds = audienceMode === 'selected' ? [...selectedMemberIds] : [];
    if (!occurrenceOnly && audienceMode === 'selected' && selectedIds.length === 0) {
      Alert.alert('请至少选择一位成员'); return;
    }
    if (target.kind === 'todo' && !dueDate) {
      Alert.alert('请选择截止时间'); return;
    }

    if (target.kind === 'event') {
      if (!startDate && !endDate) { Alert.alert('请填写开始或结束时间'); return; }
      if (startDate && !Number.isFinite(startDate.getTime())) { Alert.alert('开始时间无效'); return; }
      if (endDate && !Number.isFinite(endDate.getTime())) { Alert.alert('结束时间无效'); return; }
      if (startDate && endDate && endDate.getTime() < startDate.getTime()) { Alert.alert('结束时间不能早于开始时间'); return; }
      let recurrence: Recurrence | null = null;
      if (repeat) {
        const interval = positiveIntegerInput(repeatEvery, 10000);
        if (interval === null) { Alert.alert('重复间隔需为 1–10000 的整数'); return; }
        const anchor = startDate ?? endDate ?? new Date();
        if (repeatEndType === 'date') {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(repeatEndValue) || repeatEndValue < dateKey(anchor)) {
            Alert.alert('结束日期不能早于日程日期'); return;
          }
          recurrence = { interval, unit: repeatUnit, end_type: 'date', end_value: repeatEndValue };
        } else {
          const count = positiveIntegerInput(repeatEndValue, 10000);
          if (count === null) { Alert.alert('重复次数需为 1–10000 的整数'); return; }
          recurrence = { interval, unit: repeatUnit, end_type: 'count', end_value: count };
        }
      }
      const scope = editingEvent?.recurring ? editScope : 'series';
      const occurrenceDate = editingEvent?.recurring && scope !== 'series' ? editingEvent.occurrence_date : undefined;
      savingRef.current = true;
      setSaving(true);
      try {
        const ready = await resolvePendingAttachments();
        if (!ready) return;
        const draft: GroupEventDraft = {
          title: trimmedTitle,
          start_at: startDate ? toLocalOffsetString(startDate) : null,
          end_at: endDate ? toLocalOffsetString(endDate) : null,
          notes: notes.trim() || null,
          place_name: placeName.trim() || null,
          address: address.trim() || null,
          latitude: null,
          longitude: null,
          recurrence: occurrenceOnly ? editingEvent?.recurrence ?? null : recurrence,
          reminder_minutes: occurrenceOnly ? editingEvent?.default_reminder_minutes ?? null : reminderMinutes,
          audience_mode: occurrenceOnly ? editingEvent?.audience_mode ?? 'all' : audienceMode,
          member_ids: occurrenceOnly ? (editingEvent?.member_ids ?? []).filter(id => id !== publisherId) : selectedIds,
          attachment_ids: attachmentIdsForUpdate(ready, target.item ? savedAttachments ?? [] : undefined),
        };
        await onSaveEvent(draft, scope, occurrenceDate);
        closeEditor();
      } catch (error) {
        Alert.alert('保存失败', error instanceof Error ? error.message : '请稍后重试');
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const ready = await resolvePendingAttachments();
      if (!ready) return;
      const draft: GroupTodoDraft = {
        title: trimmedTitle,
        due_at: dueDate ? toLocalOffsetString(dueDate) : null,
        place_name: placeName.trim() || null,
        latitude: null,
        longitude: null,
        audience_mode: audienceMode,
        member_ids: selectedIds,
        attachment_ids: attachmentIdsForUpdate(ready, target.item ? savedAttachments ?? [] : undefined),
        reset_completion: Boolean(editingTodo && resetCompletion),
      };
      await onSaveTodo(draft);
      closeEditor();
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const pickerMode = pickerTarget === 'startTime' || pickerTarget === 'endTime' || pickerTarget === 'dueTime' ? 'time' : 'date';
  const pickerTitle = pickerTarget === 'startDate' ? '开始日期'
    : pickerTarget === 'startTime' ? '开始时间'
      : pickerTarget === 'endDate' ? '结束日期'
        : pickerTarget === 'endTime' ? '结束时间'
          : pickerTarget === 'dueDate' ? '截止日期'
            : pickerTarget === 'dueTime' ? '截止时间'
              : '重复结束日期';
  const pickerMinimumDate = pickerTarget === 'repeatEnd' ? (startDate ?? endDate ?? undefined) : undefined;

  const memberPicker = memberPickerOpen ? <GroupScreenModal ref={memberPickerRef} onClose={() => setMemberPickerOpen(false)}>
      <GroupModalSafeArea style={gs.modalSafe}>
        <View style={gs.pageHeader}>
          <Pressable onPress={closeMemberPicker} style={gs.headerButton} accessibilityRole="button" accessibilityLabel="返回"><Text style={gs.headerActionText}>返回</Text></Pressable>
          <Text style={gs.pageHeaderCenterTitle}>选择成员</Text>
          <Pressable disabled={selectedMemberIds.size === 0} onPress={closeMemberPicker} style={[gs.headerButton, selectedMemberIds.size === 0 && gs.memberPickerConfirmDisabled]} accessibilityRole="button" accessibilityLabel="确定">
            <Text style={gs.memberPickerConfirm}>确定</Text>
          </Pressable>
        </View>
        <View style={[gs.modalScroll, { flex: 1 }]}>
          <Text style={gs.memberPickerCount}>已选 {selectedMemberIds.size} 人</Text>
          <View style={[gs.continuousCard, { flex: 1, marginTop: 0 }]}>
            <FlatList
              data={activeMembers}
              keyExtractor={member => String(member.user_id)}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={18}
              maxToRenderPerBatch={18}
              windowSize={7}
              ListEmptyComponent={<View style={gs.emptyCard}><Text style={gs.emptyText}>暂无可选成员</Text></View>}
              renderItem={({ item, index }) => {
                const checked = selectedMemberIds.has(item.user_id);
                return <Pressable
                  onPress={() => toggleMember(item.user_id)}
                  style={[gs.row, index < activeMembers.length - 1 && gs.rowDivider, { minHeight: 56, paddingVertical: 8 }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                >
                  <View style={[gs.sourceCheckbox, checked && gs.sourceCheckboxChecked]}>
                    {checked ? <MaterialDesignIcons name="check" size={14} color="#ffffff" /> : null}
                  </View>
                  <View style={gs.rowGrow}>
                    <Text style={gs.rowTitle}>{item.nickname}</Text>
                    <Text style={gs.rowSubtitle}>{item.chronoflow_number || '—'}</Text>
                  </View>
                </Pressable>;
              }}
            />
          </View>
        </View>
      </GroupModalSafeArea>
    </GroupScreenModal> : null;

  return <>
    <GroupScreenModal ref={editorModalRef} onClose={onClose}>
    <GroupModalSafeArea style={gs.modalSafe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.formHeader}>
          <Pressable disabled={saving} onPress={closeEditor} accessibilityRole="button" accessibilityLabel="取消"><Text style={styles.closeText}>取消</Text></Pressable>
          <Text style={styles.formTitle}>{target.kind === 'event' ? (editingEvent ? '编辑群日程' : '发布群日程') : (editingTodo ? '编辑群待办' : '发布群待办')}</Text>
          <Pressable disabled={saving || attachmentBusy || !title.trim()} onPress={() => void save()} accessibilityRole="button" accessibilityLabel="保存">
            <Text style={[styles.saveText, (saving || attachmentBusy || !title.trim()) && { opacity: 0.4 }]}>{saving ? '保存中…' : '保存'}</Text>
          </Pressable>
        </View>
        <KeyboardAwareScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
          {editingRecurringEvent && <>
            <Text style={styles.formLabel}>修改范围</Text>
            <View style={[styles.recurRow, { flexWrap: 'wrap', marginTop: 0 }]}>
              {([['occurrence', '仅本次'], ['following', '本次及以后'], ['series', '整个系列']] as const).map(([value, label]) =>
                <Pressable key={value} onPress={() => setEditScope(value)} style={[styles.unitChip, editScope === value && styles.unitChipActive]} accessibilityRole="radio" accessibilityState={{ selected: editScope === value }}>
                  <Text style={[styles.unitText, editScope === value && styles.unitTextActive]}>{label}</Text>
                </Pressable>)}
            </View>
          </>}
          <Text style={styles.formLabel}>{target.kind === 'event' ? '日程名称' : '待办名称'} <Text style={{ color: dangerBright }}>*</Text></Text>
          <TextInput value={title} onChangeText={setTitle} maxLength={target.kind === 'event' ? 200 : 300} placeholder={target.kind === 'event' ? '日程名称' : '待办名称'} style={styles.formInput} />

          {target.kind === 'event' ? <>
            <Text style={styles.formLabel}>时间范围 <Text style={{ color: dangerBright }}>*</Text></Text>
            <View style={styles.formToggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.formLabelNoMargin}>开始时间</Text>
                <Text style={styles.helper}>{startDate ? '显示在开始日期，提醒和重复以此为准' : '未设置'}</Text>
              </View>
              <Pressable onPress={toggleStartDate} style={[styles.switch, !!startDate && styles.switchOn]} accessibilityRole="switch" accessibilityState={{ checked: !!startDate }}>
                <View style={[styles.switchKnob, !!startDate && styles.switchKnobOn]} />
              </Pressable>
            </View>
            {startDate && <View style={styles.dateTimeRow}>
              <Pressable style={styles.dateTimeButton} onPress={() => openPicker('startDate')} accessibilityRole="button" accessibilityLabel="选择开始日期">
                <Text style={styles.dateTimeCaption}>日期</Text>
                <Text style={styles.dateTimeValue}>{formatChineseDate(startDate)}</Text>
              </Pressable>
              <Pressable style={styles.dateTimeButton} onPress={() => openPicker('startTime')} accessibilityRole="button" accessibilityLabel="选择开始时间">
                <Text style={styles.dateTimeCaption}>时间</Text>
                <Text style={styles.dateTimeValue}>{clockLabel(startDate, '--:--')}</Text>
              </Pressable>
            </View>}
            <View style={styles.formToggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.formLabelNoMargin}>结束时间</Text>
                <Text style={styles.helper}>{endDate ? '作为日程结束时间展示' : '可选'}</Text>
              </View>
              <Pressable onPress={toggleEndDate} style={[styles.switch, !!endDate && styles.switchOn]} accessibilityRole="switch" accessibilityState={{ checked: !!endDate }}>
                <View style={[styles.switchKnob, !!endDate && styles.switchKnobOn]} />
              </Pressable>
            </View>
            {endDate && <View style={styles.dateTimeRow}>
              <Pressable style={styles.dateTimeButton} onPress={() => openPicker('endDate')} accessibilityRole="button" accessibilityLabel="选择结束日期">
                <Text style={styles.dateTimeCaption}>日期</Text>
                <Text style={styles.dateTimeValue}>{formatChineseDate(endDate)}</Text>
              </Pressable>
              <Pressable style={styles.dateTimeButton} onPress={() => openPicker('endTime')} accessibilityRole="button" accessibilityLabel="选择结束时间">
                <Text style={styles.dateTimeCaption}>时间</Text>
                <Text style={styles.dateTimeValue}>{clockLabel(endDate, '--:--')}</Text>
              </Pressable>
            </View>}
            <Text style={styles.helper}>至少填写一项；未填开始时按结束时间计算提醒和重复。</Text>
            <Text style={styles.formLabel}>备注</Text>
            <TextInput value={notes} onChangeText={setNotes} maxLength={4000} multiline placeholder="添加备注" style={[styles.formInput, styles.multiline]} />
            <Text style={styles.formLabel}>地点</Text>
            <TextInput value={placeName} onChangeText={setPlaceName} maxLength={200} placeholder="选填" style={styles.formInput} />
            <Text style={styles.formLabel}>详细地址</Text>
            <TextInput value={address} onChangeText={setAddress} maxLength={500} placeholder="选填" style={styles.formInput} />
            {!occurrenceOnly && <>
              <View style={styles.formToggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formLabelNoMargin}>重复</Text>
                  <Text style={styles.helper}>{repeat ? `每 ${repeatEvery || '1'} ${({ day: '天', week: '周', month: '月', year: '年' } as const)[repeatUnit]}重复` : '不重复'}</Text>
                </View>
                <Pressable onPress={() => setRepeat(value => !value)} style={[styles.switch, repeat && styles.switchOn]} accessibilityRole="switch" accessibilityState={{ checked: repeat }}>
                  <View style={[styles.switchKnob, repeat && styles.switchKnobOn]} />
                </Pressable>
              </View>
              {repeat && <View style={styles.recurBox}>
                <Text style={styles.helper}>每隔 <Text style={{ color: dangerBright }}>*</Text></Text>
                <View style={styles.recurRow}>
                  <TextInput value={repeatEvery} onChangeText={setRepeatEvery} keyboardType="number-pad" style={[styles.formInput, { width: 70, textAlign: 'center' }]} accessibilityLabel="重复间隔" />
                  {(['day', 'week', 'month', 'year'] as const).map(unit => <Pressable key={unit} onPress={() => setRepeatUnit(unit)} style={[styles.unitChip, repeatUnit === unit && styles.unitChipActive]}><Text style={[styles.unitText, repeatUnit === unit && styles.unitTextActive]}>{({ day: '天', week: '周', month: '月', year: '年' })[unit]}</Text></Pressable>)}
                </View>
                <Text style={styles.formLabel}>结束条件 <Text style={{ color: dangerBright }}>*</Text></Text>
                <View style={styles.recurRow}>
                  {(['date', 'count'] as const).map(type => <Pressable key={type} onPress={() => chooseRepeatEndType(type)} style={[styles.unitChip, repeatEndType === type && styles.unitChipActive]}><Text style={[styles.unitText, repeatEndType === type && styles.unitTextActive]}>{type === 'date' ? '指定日期' : '指定次数'}</Text></Pressable>)}
                </View>
                {repeatEndType === 'date'
                  ? <Pressable onPress={() => openPicker('repeatEnd')} style={styles.dateTimeButton} accessibilityRole="button" accessibilityLabel="选择重复结束日期">
                    <Text style={styles.dateTimeCaption}>结束日期</Text>
                    <Text style={styles.dateTimeValue}>{repeatEndDateLabel}</Text>
                  </Pressable>
                  : <View style={styles.reminderInputRow}>
                    <TextInput value={repeatEndValue} onChangeText={setRepeatEndValue} keyboardType="number-pad" placeholder="重复次数" style={[styles.formInput, styles.reminderInput]} />
                    <Text style={styles.reminderUnit}>次</Text>
                  </View>}
              </View>}
              <Text style={styles.formLabel}>默认提醒</Text>
              <View style={[styles.recurRow, { flexWrap: 'wrap', marginVertical: 0 }]}>
                {[{ value: null, label: '不提醒' }, { value: 0, label: '准时' }, { value: 10, label: '10 分钟前' }, { value: 30, label: '30 分钟前' }, { value: 60, label: '1 小时前' }].map(option => {
                  const active = reminderMinutes === option.value;
                  return <Pressable key={String(option.value)} onPress={() => setReminderMinutes(option.value)} style={[styles.unitChip, active && styles.unitChipActive]}><Text style={[styles.unitText, active && styles.unitTextActive]}>{option.label}</Text></Pressable>;
                })}
              </View>
            </>}
          </> : <>
            <Text style={styles.formLabel}>日期和时间 <Text style={{ color: dangerBright }}>*</Text></Text>
            <View style={styles.dateTimeRow}>
              <Pressable style={styles.dateTimeButton} onPress={() => openPicker('dueDate')} accessibilityRole="button" accessibilityLabel="选择截止日期">
                <Text style={styles.dateTimeCaption}>日期</Text>
                <Text style={styles.dateTimeValue}>{dueDate ? formatChineseDate(dueDate) : '选择日期'}</Text>
              </Pressable>
              <Pressable style={styles.dateTimeButton} onPress={() => openPicker('dueTime')} accessibilityRole="button" accessibilityLabel="选择截止时间">
                <Text style={styles.dateTimeCaption}>时间</Text>
                <Text style={styles.dateTimeValue}>{clockLabel(dueDate, '选择时间')}</Text>
              </Pressable>
            </View>
            <Text style={styles.formLabel}>地点</Text>
            <TextInput value={placeName} onChangeText={setPlaceName} maxLength={200} placeholder="选填" style={styles.formInput} />
            {editingTodo && <View style={styles.formToggleRow}>
              <Text style={styles.formLabelNoMargin}>重置成员完成状态</Text>
              <Pressable onPress={() => setResetCompletion(value => !value)} style={[styles.switch, resetCompletion && styles.switchOn]} accessibilityRole="switch" accessibilityState={{ checked: resetCompletion }}>
                <View style={[styles.switchKnob, resetCompletion && styles.switchKnobOn]} />
              </Pressable>
            </View>}
          </>}

          {!occurrenceOnly && <>
            <Text style={styles.formLabel}>可见范围</Text>
            <View style={[styles.recurRow, { flexWrap: 'wrap', marginVertical: 0 }]}>
              <Pressable onPress={() => setAudienceMode('all')} style={[styles.unitChip, audienceMode === 'all' && styles.unitChipActive]} accessibilityRole="radio" accessibilityState={{ selected: audienceMode === 'all' }}><Text style={[styles.unitText, audienceMode === 'all' && styles.unitTextActive]}>全部成员</Text></Pressable>
              <Pressable onPress={() => setAudienceMode('selected')} style={[styles.unitChip, audienceMode === 'selected' && styles.unitChipActive]} accessibilityRole="radio" accessibilityState={{ selected: audienceMode === 'selected' }}><Text style={[styles.unitText, audienceMode === 'selected' && styles.unitTextActive]}>指定成员</Text></Pressable>
            </View>
            {audienceMode === 'selected' && <Pressable onPress={() => setMemberPickerOpen(true)} style={[styles.formInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }]} accessibilityRole="button">
              <Text style={[styles.dateTimeValue, selectedMemberIds.size === 0 && { color: textTertiaryGray2, fontWeight: '400' }]}>{selectedMemberIds.size > 0 ? `已选 ${selectedMemberIds.size} 人` : '选择成员'}</Text>
              <MaterialDesignIcons name="chevron-right" size={20} color={textTertiaryGray2} />
            </Pressable>}
          </>}

          <AttachmentField token={token} attachments={attachments} busy={attachmentBusy} progress={attachmentProgress}
            maxTotalBytes={GROUP_ATTACHMENT_MAX_TOTAL_BYTES}
            onAdd={source => void addAttachments(source)} onRemove={removeAttachment} />
        </KeyboardAwareScrollView>
      </KeyboardAvoidingView>
    </GroupModalSafeArea>
    <GroupDateTimePickerSheet
      visible={pickerTarget !== null}
      value={pickerValue}
      title={pickerTitle}
      mode={pickerMode}
      minimumDate={pickerMinimumDate}
      onChange={setPickerValue}
      onCancel={closePicker}
      onConfirm={applyPicker}
    />
    </GroupScreenModal>
    {memberPicker}
  </>;
}
