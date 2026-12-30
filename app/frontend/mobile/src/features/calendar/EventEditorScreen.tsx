import * as themeTokens from '../../shared/styles/theme';
import { danger, iconMuted, inkStrong, surface } from '../../shared/styles/theme';
import React from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import { AttachmentField } from '../../shared/components/AttachmentField';
import { DateTimePickerSheet } from '../../shared/components/DateTimePickerSheet';
import { KeyboardAwareScrollView } from '../../shared/components/KeyboardAwareScrollView';
import MapPicker from '../../shared/components/MapPicker';
import PlaceSearch from '../../shared/components/PlaceSearch';
import { EVENT_NOTES_MAX_LENGTH } from '../../shared/domain/limits';
import type { MapEntry } from '../../shared/domain/mapConsent';
import { quickEntryLocalValue, recognizedTimeRange } from '../../shared/domain/quickEntry';
import { dateFromKey, formatChineseDate, localInput } from '../../shared/domain/schedule';
import type { EventItem } from '../../shared/models/api';
import { styles } from '../../shared/styles/appStyles';
import { useMapConsent } from '../maps/useMapConsent';
import { QuickEntry } from '../quickEntry/QuickEntry';
import { eventImportHasChanges } from './calendarImportDraft';
import { syncEventToSystemCalendar } from './systemCalendar';
import type { SystemCalendarController } from './useSystemCalendar';
import type { useEventController } from './useEventController';

function MapGlyph() {
  return <MaterialDesignIcons name="map-search-outline" size={26} color={themeTokens.textDarkMutedAlt} />;
}

function DeleteGlyph({ color = danger }: { color?: string }) {
  return <MaterialDesignIcons name="delete-outline" size={23} color={color} />;
}

type Props = {
  controller: ReturnType<typeof useEventController>;
  token: string | null;
  load: (token: string) => Promise<void>;
  requestMap: (entry: MapEntry) => Promise<void>;
  systemCalendar: SystemCalendarController;
  testBuildTag: string;
  statusBarOffset: number;
};

/** 日程新建/编辑整屏表单；状态与请求全部来自 useEventController。 */
export function EventEditorScreen({ controller, token, load, requestMap, systemCalendar, testBuildTag: TEST_BUILD_TAG, statusBarOffset }: Props) {
  const Alert = useAppDialog();
  const mapConsent = useMapConsent();
  const { bulkSelecting, setBulkSelecting, selectedEventIds, setSelectedEventIds, bulkDeleting, setBulkDeleting, editor, setEditor, editing, setEditing, eventSaving, setEventSaving, title, setTitle, startAt, setStartAt, endAt, setEndAt, notes, setNotes, pickerTarget, setPickerTarget, pickerValue, setPickerValue, place, setPlace, placeText, setPlaceText, placeResults, setPlaceResults, placeSearchOpen, setPlaceSearchOpen, placeSearchError, setPlaceSearchError, placeSearching, setPlaceSearching, placeSearchComplete, setPlaceSearchComplete, manualAddress, setManualAddress, mapVisible, setMapVisible, repeat, setRepeat, repeatEvery, setRepeatEvery, repeatUnit, setRepeatUnit, endType, setEndType, endValue, setEndValue, reminderOn, setReminderOn, reminderAhead, setReminderAhead, reminderMinutes, setReminderMinutes, attachments: eventAttachments, attachmentBusy: eventAttachmentBusy, attachmentProgress: eventAttachmentProgress, addAttachments: addEventAttachments, addQuickAttachments: addEventQuickAttachments, addSharedAttachment: addEventSharedAttachment, removeAttachment: removeEventAttachment, openDateTimePicker, applyPickerValue, chooseRecurrenceEndType, saveEvent, startEventSelection, toggleEventSelection, cancelEventSelection, confirmBulkDelete, deleteEvent, openEditor, openDraftEditor, applyDraftEditorRecognition } = controller;
  const startDate = startAt ? new Date(startAt) : null;
  const startDateLabel = startDate ? formatChineseDate(startDate) : '选择日期';
  const startTimeLabel = startDate ? startDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '选择时间';
  const endDate = endAt ? new Date(endAt) : null;
  const endDateLabel = endDate ? formatChineseDate(endDate) : '选择日期';
  const endTimeLabel = endDate ? endDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '选择时间';
  const recurrenceEndDate = dateFromKey(endValue);
  const recurrenceEndDateLabel = recurrenceEndDate ? formatChineseDate(recurrenceEndDate) : '请选择日期';
  const anchorDate = startDate ?? endDate ?? new Date();
  const recurrenceEndMinimum = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  const pickerTitle = pickerTarget === 'startDate' ? '开始日期' : pickerTarget === 'startTime' ? '开始时间' : pickerTarget === 'endDate' ? '截止日期' : pickerTarget === 'endTime' ? '截止时间' : pickerTarget === 'recurrenceEnd' ? '重复结束日期' : '';
  const pickerClearable = (pickerTarget === 'startDate' || pickerTarget === 'startTime') ? !!startAt : (pickerTarget === 'endDate' || pickerTarget === 'endTime') ? !!endAt : false;
  function clearPickerValue() {
    if (pickerTarget === 'startDate' || pickerTarget === 'startTime') setStartAt('');
    else if (pickerTarget === 'endDate' || pickerTarget === 'endTime') setEndAt('');
    setPickerTarget(null);
  }

  return <>
    <View style={{ flex: 1 }}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={statusBarOffset}><View style={styles.formHeader}><Pressable disabled={eventSaving || eventAttachmentBusy} onPress={() => setEditor(false)}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>{editing ? '编辑日程' : '新建日程'}{TEST_BUILD_TAG ? ` · ${TEST_BUILD_TAG}` : ''}</Text><Pressable disabled={eventSaving} onPress={saveEvent}><Text style={styles.saveText}>{eventSaving ? '保存中…' : '保存'}</Text></Pressable></View><KeyboardAwareScrollView contentContainerStyle={styles.formContent}><QuickEntry token={token} kind="event" attachments={eventAttachments} busy={eventAttachmentBusy} onAdd={addEventQuickAttachments} onRemove={removeEventAttachment} onBatchSaved={async saved => {
        for (const item of saved) await syncEventToSystemCalendar(item);
        if (saved.some(item => item.reminder_minutes != null)) {
          try {
            const current = await Notifications.getPermissionsAsync();
            if (!current.granted && !(await Notifications.requestPermissionsAsync()).granted) Alert.alert('提醒未开启', '日程已添加。允许系统通知后才能收到提醒。');
          } catch { Alert.alert('提醒未开启', '日程已添加，请检查系统通知设置。'); }
        }
        if (!editing) {
          for (const attachment of eventAttachments) removeEventAttachment(attachment);
          setEditor(false);
        }
        if (token) await load(token);
      }} onApply={draft => {
        if (draft.title) setTitle(draft.title);
        const times = recognizedTimeRange(draft);
        const fallback = startAt || endAt || localInput();
        const recognizedStart = times.start ? quickEntryLocalValue(times.start, fallback) : null;
        const recognizedEnd = times.end ? quickEntryLocalValue(times.end, fallback) : null;
        if (recognizedStart || recognizedEnd) {
          setStartAt(recognizedStart ?? '');
          setEndAt(recognizedEnd ?? '');
        }
        if (draft.notes) setNotes(draft.notes);
        if (draft.address) setManualAddress(draft.address);
      }} /><Text style={styles.formLabel}>日程名称 <Text style={{ color: themeTokens.dangerBright }}>*</Text></Text><TextInput value={title} onChangeText={setTitle} placeholder="日程名称" style={styles.formInput} />
      <View style={styles.formRequiredLabelRow}>
        <Text style={styles.formLabelNoMargin}>开始时间和截止时间</Text>
        <Text style={[styles.formLabelNoMargin, { color: themeTokens.dangerBright }]}>*</Text>
      </View>
      <View style={styles.dateTimeGrid}>
        <View style={styles.dateTimeGroup}>
          <View style={styles.dateTimeGridRow}>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeDateButton]} onPress={() => openDateTimePicker('startDate')} accessibilityRole="button" accessibilityLabel="选择开始日期">
              <Text style={styles.dateTimeCaption}>日期</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !startDate && styles.dateTimePlaceholder]}>{startDateLabel}</Text>
            </Pressable>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeClockButton]} onPress={() => openDateTimePicker('startTime')} accessibilityRole="button" accessibilityLabel="选择开始时间">
              <Text style={styles.dateTimeCaption}>时间</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !startDate && styles.dateTimePlaceholder]}>{startTimeLabel}</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.dateTimeGroup}>
          <View style={styles.dateTimeGridRow}>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeDateButton]} onPress={() => openDateTimePicker('endDate')} accessibilityRole="button" accessibilityLabel="选择截止日期">
              <Text style={styles.dateTimeCaption}>日期</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !endDate && styles.dateTimePlaceholder]}>{endDateLabel}</Text>
            </Pressable>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeClockButton]} onPress={() => openDateTimePicker('endTime')} accessibilityRole="button" accessibilityLabel="选择截止时间">
              <Text style={styles.dateTimeCaption}>时间</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !endDate && styles.dateTimePlaceholder]}>{endTimeLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
      <Text style={styles.formLabel}>备注</Text><TextInput value={notes} onChangeText={setNotes} placeholder="添加备注" multiline maxLength={EVENT_NOTES_MAX_LENGTH} style={[styles.formInput, styles.multiline]} />
      {notes.length >= EVENT_NOTES_MAX_LENGTH - 200 && <Text style={styles.formHint}>备注最多 {EVENT_NOTES_MAX_LENGTH} 字，还可输入 {Math.max(0, EVENT_NOTES_MAX_LENGTH - notes.length)} 字</Text>}
      <Text style={styles.formLabel}>地点</Text><View style={{ flexDirection: 'row', alignItems: 'center' }}><TextInput value={placeText} onChangeText={value => { setPlaceText(value); setPlace(null); setPlaceResults([]); setPlaceSearchError(false); setPlaceSearching(Boolean(value.trim())); setPlaceSearchComplete(false); setPlaceSearchOpen(true); }} onFocus={() => void requestMap('calendar-search')} placeholder="输入地点搜索" style={[styles.formInput, { flex: 1 }]} /><Pressable onPress={() => void requestMap('calendar-picker')} accessibilityRole="button" accessibilityLabel="打开地图选点" style={{ paddingHorizontal: 15, paddingVertical: 10 }}><MapGlyph /></Pressable></View>
      {editor && mapConsent.accepted && placeSearchOpen && !!placeText.trim() && <PlaceSearch keyword={placeText} onSearching={keyword => { if (keyword === placeText.trim()) { setPlaceResults([]); setPlaceSearchError(false); setPlaceSearching(true); setPlaceSearchComplete(false); } }} onResults={(keyword, results, error) => { if (keyword === placeText.trim()) { setPlaceResults(results); setPlaceSearchError(error); setPlaceSearching(false); setPlaceSearchComplete(true); } }} />}
      {placeSearchOpen && !!placeText.trim() && mapConsent.accepted && (placeResults.length > 0 || placeSearchError || placeSearching || placeSearchComplete) && <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator style={{ maxHeight: 220, backgroundColor: surface, borderWidth: 1, borderColor: themeTokens.borderSoftAlt4, borderRadius: 10, marginTop: 4 }}>{placeResults.map((result, index) => <Pressable key={`${result.latitude}-${result.longitude}-${index}`} onPress={() => { setPlace(result); setPlaceText(result.name); setPlaceSearchOpen(false); setPlaceResults([]); setPlaceSearching(false); setPlaceSearchComplete(false); }} style={{ padding: 12, borderBottomWidth: index === placeResults.length - 1 ? 0 : 1, borderColor: themeTokens.surfaceSoft }}><Text>{result.name}</Text>{!!result.address && <Text style={{ color: themeTokens.textGray888, marginTop: 3 }} numberOfLines={1}>{result.address}</Text>}</Pressable>)}{placeSearching && <ActivityIndicator color={inkStrong} accessibilityLabel="加载中" style={{ padding: 12 }} />}{placeSearchError && <Text style={{ padding: 12, color: themeTokens.textGray888 }}>搜索暂不可用，请尝试使用地图选点</Text>}{placeSearchComplete && !placeSearching && !placeSearchError && placeResults.length === 0 && <Text style={{ padding: 12, color: themeTokens.textGray888 }}>暂无搜索结果</Text>}</ScrollView>}
      <Text style={styles.formLabel}>详细地址</Text><TextInput value={manualAddress} onChangeText={setManualAddress} placeholder="门牌号、楼栋等" style={styles.formInput} />
      <View style={styles.formToggleRow}><View><Text style={styles.formLabelNoMargin}>重复</Text><Text style={styles.helper}>{repeat ? `每 ${repeatEvery || '1'} ${({ day: '天', week: '周', month: '月', year: '年' } as const)[repeatUnit]}重复` : '不重复'}</Text></View><Pressable onPress={() => setRepeat(!repeat)} style={[styles.switch, repeat && styles.switchOn]}><View style={[styles.switchKnob, repeat && styles.switchKnobOn]} /></Pressable></View>
      {repeat && <View style={styles.recurBox}><Text style={styles.helper}>每隔 <Text style={{ color: themeTokens.dangerBright }}>*</Text></Text><View style={styles.recurRow}><TextInput value={repeatEvery} onChangeText={setRepeatEvery} keyboardType="number-pad" style={[styles.formInput, { width: 70, textAlign: 'center' }]} />{(['day', 'week', 'month', 'year'] as const).map((unit, i) => <Pressable key={unit} onPress={() => setRepeatUnit(unit)} style={[styles.unitChip, repeatUnit === unit && styles.unitChipActive]}><Text style={[styles.unitText, repeatUnit === unit && styles.unitTextActive]}>{['天', '周', '月', '年'][i]}</Text></Pressable>)}</View>
        <Text style={styles.formLabel}>结束条件 <Text style={{ color: themeTokens.dangerBright }}>*</Text></Text><View style={styles.recurRow}>{(['date', 'count'] as const).map((t, i) => <Pressable key={t} onPress={() => chooseRecurrenceEndType(t)} style={[styles.unitChip, endType === t && styles.unitChipActive]}><Text style={[styles.unitText, endType === t && styles.unitTextActive]}>{['指定日期', '指定次数'][i]}</Text></Pressable>)}</View>{endType === 'date' ? <Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('recurrenceEnd')}><Text style={styles.dateTimeCaption}>结束日期</Text><Text style={styles.dateTimeValue}>{recurrenceEndDateLabel}</Text></Pressable> : <><View style={styles.reminderInputRow}>
          <TextInput value={endValue} onChangeText={setEndValue} placeholder="重复次数" keyboardType="number-pad" style={[styles.formInput, styles.reminderInput]} />
          <Text style={styles.reminderUnit}>次</Text>
        </View>
        </>}</View>}
      <View style={styles.formToggleRow}>
        <View><Text style={styles.formLabelNoMargin}>提醒</Text><Text style={styles.helper}>{reminderOn ? (reminderAhead ? `提前 ${reminderMinutes || '0'} 分钟提醒` : '准时提醒') : '不提醒'}</Text></View>
        <Pressable onPress={() => setReminderOn(!reminderOn)} style={[styles.switch, reminderOn && styles.switchOn]} accessibilityRole="switch" accessibilityState={{ checked: reminderOn }}>
          <View style={[styles.switchKnob, reminderOn && styles.switchKnobOn]} />
        </Pressable>
      </View>
      {reminderOn && <View style={styles.recurBox}>
        <Text style={styles.formLabel}>提醒方式</Text>
        <View style={styles.recurRow}>
          <Pressable onPress={() => setReminderAhead(false)} style={[styles.unitChip, !reminderAhead && styles.unitChipActive]}>
            <Text style={[styles.unitText, !reminderAhead && styles.unitTextActive]}>准时</Text>
          </Pressable>
          <Pressable onPress={() => setReminderAhead(true)} style={[styles.unitChip, reminderAhead && styles.unitChipActive]}>
            <Text style={[styles.unitText, reminderAhead && styles.unitTextActive]}>提前</Text>
          </Pressable>
        </View>
        {reminderAhead && <>
          <Text style={styles.helper}>提醒分钟数 <Text style={{ color: themeTokens.dangerBright }}>*</Text></Text><View style={styles.reminderInputRow}>
            <TextInput value={reminderMinutes} onChangeText={setReminderMinutes} keyboardType="number-pad" placeholder="提醒分钟数" style={[styles.formInput, styles.reminderInput]} />
            <Text style={styles.reminderUnit}>分钟前</Text>
          </View>
        </>}
      </View>}
      <AttachmentField token={token} attachments={eventAttachments} busy={eventAttachmentBusy}
        progress={eventAttachmentProgress} onAdd={source => void addEventAttachments(source)}
        onRemove={removeEventAttachment} />
      </KeyboardAwareScrollView>{editing && <View style={styles.bottomNav}><Pressable disabled={eventSaving || systemCalendar.busy} onPress={() => { if (eventImportHasChanges(editing, { title, startAt, endAt, notes, placeText, address: manualAddress, place, repeat, repeatEvery, repeatUnit, endType, endValue })) { Alert.alert('请先保存修改'); return; } void systemCalendar.addSelected([editing], []); }} accessibilityRole="button" accessibilityLabel="导入系统日历" style={styles.navItem}><MaterialDesignIcons name="calendar-import" size={23} color={iconMuted} /><Text style={styles.navText}>导入日历</Text></Pressable><Pressable disabled={eventSaving} onPress={deleteEvent} accessibilityRole="button" accessibilityLabel="删除日程" style={styles.navItem}><DeleteGlyph /><Text style={[styles.navText, { color: danger }]}>删除</Text></Pressable></View>}</KeyboardAvoidingView></View>
    <DateTimePickerSheet target={pickerTarget} value={pickerValue} title={pickerTitle} minimumDate={pickerTarget === 'recurrenceEnd' ? recurrenceEndMinimum : undefined} onClear={pickerClearable ? clearPickerValue : undefined} onChange={setPickerValue} onCancel={() => setPickerTarget(null)} onConfirm={() => { applyPickerValue(pickerValue); setPickerTarget(null); }} />
    {mapVisible && <MapPicker visible onClose={() => setMapVisible(false)} onPick={value => { setPlace(value); setPlaceText(value.name); setPlaceSearchOpen(false); setPlaceSearching(false); setPlaceSearchComplete(false); }} />}
  </>;
}
