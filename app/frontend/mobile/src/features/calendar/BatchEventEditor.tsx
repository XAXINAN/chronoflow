import * as themeTokens from '../../shared/styles/theme';
import { inkStrong, surface } from '../../shared/styles/theme';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { addDays, dateFromKey, dateKey, formatChineseDate, localInput, positiveIntegerInput } from './schedule';
import { EVENT_NOTES_MAX_LENGTH } from '../../shared/domain/limits';
import { useMapConsent } from '../maps/useMapConsent';
import type { MapEntry } from '../../shared/domain/mapConsent';
import type { BatchDraft } from '../../shared/domain/eventBatch';
import { quickEntryDate, recognizedTimeRange } from '../../shared/domain/quickEntry';
import { ATTACHMENT_MAX_COUNT, attachmentDraftKey } from '../../shared/domain/attachments';
import type { AttachmentSource, DraftAttachment } from '../../shared/domain/attachments';
import type { Recurrence } from '../../shared/models/api';
import {
  attachmentErrorMessage,
  captureAttachmentPhoto,
  pickAttachmentDocuments,
  pickAttachmentImages,
  uploadPickedAttachments,
} from '../../shared/services/attachments';
import { styles } from '../../shared/styles/appStyles';
import { AttachmentField } from '../../shared/components/AttachmentField';
import { useAppDialog } from '../../shared/components/AppDialog';
import { DateTimePickerSheet } from '../../shared/components/DateTimePickerSheet';
import MapPicker from '../../shared/components/MapPicker';
import PlaceSearch from '../../shared/components/PlaceSearch';
import type { PlaceResult } from '../../shared/components/PlaceSearch';

type Props = { value: BatchDraft; token: string | null; onChange: (value: Partial<BatchDraft>) => void; onDone: () => void; onBusyChange: (busy: boolean) => void };
export function BatchEventEditor({ value, token, onChange, onDone, onBusyChange }: Props) {
  const Alert = useAppDialog();
  const [picker, setPicker] = useState<'startDate' | 'startTime' | 'endDate' | 'endTime' | 'recurrenceEnd' | null>(null);
  const [pickerValue, setPickerValue] = useState(new Date());
  const initialRange = recognizedTimeRange(value);
  const initialAnchor = quickEntryDate(initialRange.start) ?? quickEntryDate(initialRange.end) ?? new Date();
  const [repeat, setRepeat] = useState(Boolean(value.recurrence));
  const [interval, setInterval] = useState(String(value.recurrence?.interval ?? 1));
  const [unit, setUnit] = useState<Recurrence['unit']>(value.recurrence?.unit ?? 'week');
  const [endType, setEndType] = useState<'date' | 'count'>(value.recurrence?.end_type === 'count' ? 'count' : 'date');
  const [endValue, setEndValue] = useState(String(value.recurrence?.end_value ?? dateKey(addDays(initialAnchor, 7))));
  const [reminder, setReminder] = useState(value.reminder_minutes != null);
  const [ahead, setAhead] = useState((value.reminder_minutes ?? 0) > 0);
  const [minutes, setMinutes] = useState(String(value.reminder_minutes || 10));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searchError, setSearchError] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const consent = useMapConsent();
  const patch = (part: Partial<BatchDraft>) => onChange(part);
  const range = recognizedTimeRange(value);
  const startTime = range.start;
  const endTime = range.end;
  const startDate = quickEntryDate(startTime);
  const endDate = quickEntryDate(endTime);
  const anchorDate = startDate ?? endDate ?? new Date();
  const attachments = value.attachments ?? [];
  const sourceAttachments = value.sourceAttachments ?? [];
  const allAttachments = [...sourceAttachments, ...attachments];
  function setRange(nextStart: string, nextEnd: string) {
    patch({ start_time: nextStart, end_time: nextEnd, time: nextStart || nextEnd });
  }
  function withDatePart(base: Date | null, picked: Date) {
    const next = new Date(base ?? picked);
    next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    return localInput(next);
  }
  function withTimePart(base: Date | null, picked: Date) {
    const next = new Date(base ?? picked);
    next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    return localInput(next);
  }
  function openPicker(target: 'startDate' | 'startTime' | 'endDate' | 'endTime' | 'recurrenceEnd') {
    const now = new Date();
    const value = target === 'startDate' || target === 'startTime'
      ? startDate ?? now
      : target === 'endDate' || target === 'endTime'
        ? endDate ?? now
        : dateFromKey(endValue) ?? addDays(anchorDate, 7);
    setPickerValue(value);
    setPicker(target);
  }
  function confirmPicker() {
    if (picker === 'recurrenceEnd') setEndValue(dateKey(pickerValue));
    else if (picker === 'startDate') setRange(withDatePart(startDate, pickerValue), endTime);
    else if (picker === 'startTime') setRange(withTimePart(startDate, pickerValue), endTime);
    else if (picker === 'endDate') setRange(startTime, withDatePart(endDate, pickerValue));
    else if (picker === 'endTime') setRange(startTime, withTimePart(endDate, pickerValue));
    setPicker(null);
  }
  const pickerClearable = (picker === 'startDate' || picker === 'startTime') ? !!startTime : (picker === 'endDate' || picker === 'endTime') ? !!endTime : false;
  function clearPicker() {
    if (picker === 'startDate' || picker === 'startTime') setRange('', endTime);
    else if (picker === 'endDate' || picker === 'endTime') setRange(startTime, '');
    setPicker(null);
  }
  async function requestMap(entry: MapEntry) {
    const open = () => entry === 'calendar-picker' ? setMapOpen(true) : setSearchOpen(true);
    const decision = await consent.request(entry);
    if (decision.action === 'open') { open(); return; }
    Alert.alert('使用高德地图', '地图和地点搜索由北京高德图强科技有限公司提供。搜索词及所选地点坐标会发送给高德，用于地图和地点搜索。打开地图时可授权获取当前位置；拒绝定位仍可搜索或手动选点。', [
      { text: '暂不使用', style: 'cancel' }, { text: '同意并继续', onPress: () => { void consent.accept().then(open); } },
    ]);
  }
  async function add(source: AttachmentSource) {
    if (!token || busy || allAttachments.length >= ATTACHMENT_MAX_COUNT) return;
    setBusy(true); onBusyChange(true);
    try {
      const remaining = ATTACHMENT_MAX_COUNT - allAttachments.length;
      let picked: Awaited<ReturnType<typeof pickAttachmentDocuments>>;
      if (source === 'images') picked = await pickAttachmentImages(remaining);
      else if (source === 'documents') picked = await pickAttachmentDocuments(remaining);
      else {
        const photo = await captureAttachmentPhoto();
        picked = photo ? [photo] : [];
      }
      if (!picked.length) return;
      const result = await uploadPickedAttachments(token, picked, (current, total) => setProgress(`上传中 ${current}/${total}`));
      patch({ attachments: [...attachments, ...result.added] });
      if (result.failures.length) Alert.alert('部分附件上传失败', result.failures.map(item => `${item.name}：${item.message}`).join('\n'));
    } catch (error) { Alert.alert('添加附件失败', attachmentErrorMessage(error)); }
    finally { setBusy(false); onBusyChange(false); setProgress(null); }
  }
  function remove(item: DraftAttachment) {
    const key = attachmentDraftKey(item);
    if (sourceAttachments.some(source => attachmentDraftKey(source) === key)) patch({ sourceAttachments: sourceAttachments.filter(source => attachmentDraftKey(source) !== key) });
    else if (!('pending' in item)) patch({ attachments: attachments.filter(attachment => attachment.id !== item.id) });
  }
  function done() {
    if (busy) return;
    if (!value.title.trim()) { Alert.alert('请填写日程名称'); return; }
    if ((!startTime && !endTime) || (startTime && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startTime)) || (endTime && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(endTime))) { Alert.alert('请选择日期和时间'); return; }
    if ((startTime && !startDate) || (endTime && !endDate)) { Alert.alert('日期或时间无效'); return; }
    if (startDate && endDate && endDate.getTime() < startDate.getTime()) { Alert.alert('截止时间不能早于开始时间'); return; }
    const repeatInterval = positiveIntegerInput(interval, 10000);
    const repeatCount = positiveIntegerInput(endValue, 10000);
    const reminderMinutes = positiveIntegerInput(minutes, 525600);
    if (repeat && repeatInterval === null) { Alert.alert('重复间隔无效'); return; }
    if (repeat && endType === 'count' && repeatCount === null) { Alert.alert('重复次数无效'); return; }
    if (repeat && endType === 'date' && (!dateFromKey(endValue) || endValue < dateKey(startDate ?? endDate ?? new Date()))) { Alert.alert('结束日期无效'); return; }
    if (reminder && ahead && reminderMinutes === null) { Alert.alert('提醒分钟数无效'); return; }
    patch({ recurrence: repeat ? { interval: repeatInterval!, unit, end_type: endType, end_value: endType === 'date' ? endValue : repeatCount! } : null, reminder_minutes: reminder ? (ahead ? reminderMinutes! : 0) : null });
    onDone();
  }
  return <>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formContent}>
      <Text style={styles.formLabel}>日程名称 <Text style={{color:themeTokens.dangerBright}}>*</Text></Text><TextInput value={value.title} onChangeText={title => patch({title})} placeholder="日程名称" maxLength={200} style={styles.formInput} />
      <View style={styles.formRequiredLabelRow}>
        <Text style={styles.formLabelNoMargin}>开始时间和截止时间</Text>
        <Text style={[styles.formLabelNoMargin, { color: themeTokens.dangerBright }]}>*</Text>
      </View>
      <View style={styles.dateTimeGrid}>
        <View style={styles.dateTimeGroup}>
          <View style={styles.dateTimeGridRow}>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeDateButton]} onPress={() => openPicker('startDate')} accessibilityRole="button" accessibilityLabel="选择开始日期">
              <Text style={styles.dateTimeCaption}>日期</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !startDate && styles.dateTimePlaceholder]}>{startDate ? formatChineseDate(startDate) : '选择日期'}</Text>
            </Pressable>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeClockButton]} onPress={() => openPicker('startTime')} accessibilityRole="button" accessibilityLabel="选择开始时间">
              <Text style={styles.dateTimeCaption}>时间</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !startTime.includes('T') && styles.dateTimePlaceholder]}>{startTime.includes('T') ? startTime.slice(11, 16) : '选择时间'}</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.dateTimeGroup}>
          <View style={styles.dateTimeGridRow}>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeDateButton]} onPress={() => openPicker('endDate')} accessibilityRole="button" accessibilityLabel="选择截止日期">
              <Text style={styles.dateTimeCaption}>日期</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !endDate && styles.dateTimePlaceholder]}>{endDate ? formatChineseDate(endDate) : '选择日期'}</Text>
            </Pressable>
            <Pressable style={[styles.dateTimeGridButton, styles.dateTimeClockButton]} onPress={() => openPicker('endTime')} accessibilityRole="button" accessibilityLabel="选择截止时间">
              <Text style={styles.dateTimeCaption}>时间</Text>
              <Text numberOfLines={1} style={[styles.dateTimeValueSmall, !endTime.includes('T') && styles.dateTimePlaceholder]}>{endTime.includes('T') ? endTime.slice(11, 16) : '选择时间'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
      <Text style={styles.formLabel}>备注</Text><TextInput value={value.notes} onChangeText={notes => patch({notes})} placeholder="添加备注" multiline maxLength={EVENT_NOTES_MAX_LENGTH} style={[styles.formInput,styles.multiline]} />
      <Text style={styles.formLabel}>地点</Text><View style={{flexDirection:'row',alignItems:'center'}}><TextInput value={value.place_name} onChangeText={place_name => {patch({place_name, latitude:null, longitude:null}); setResults([]); setSearchError(false); setSearching(Boolean(place_name.trim())); setSearched(false); setSearchOpen(true);}} onFocus={() => void requestMap('calendar-search')} placeholder="输入地点搜索" style={[styles.formInput,{flex:1}]} /><Pressable accessibilityLabel="打开地图选点" onPress={() => void requestMap('calendar-picker')} style={{padding:15}}><MaterialDesignIcons name="map-marker-outline" size={22} color={themeTokens.textDarkMutedAlt} /></Pressable></View>
      {consent.accepted && searchOpen && !!value.place_name.trim() && <PlaceSearch keyword={value.place_name} onSearching={keyword => { if (keyword === value.place_name.trim()) { setResults([]); setSearchError(false); setSearching(true); setSearched(false); } }} onResults={(keyword, list, error) => { if (keyword === value.place_name.trim()) { setResults(list); setSearchError(error); setSearching(false); setSearched(true); } }} />}
      {consent.accepted && searchOpen && !!value.place_name.trim() && (results.length > 0 || searching || searched || searchError) && <View style={{backgroundColor:surface,borderRadius:8}}>{results.map((item,index) => <Pressable key={`${item.latitude}-${item.longitude}-${index}`} style={{padding:12}} onPress={() => {patch({place_name:item.name, latitude:item.latitude, longitude:item.longitude}); setSearchOpen(false); setResults([]);}}><Text>{item.name}</Text>{!!item.address && <Text>{item.address}</Text>}</Pressable>)}{searching && <ActivityIndicator color={inkStrong} accessibilityLabel="加载中" style={{padding:12}} />}{searchError && <Text style={{padding:12}}>搜索暂不可用</Text>}{searched && !searchError && !searching && results.length === 0 && <Text style={{padding:12}}>暂无搜索结果</Text>}</View>}
      <Text style={styles.formLabel}>详细地址</Text><TextInput value={value.address} onChangeText={address => patch({address})} placeholder="门牌号、楼栋等" style={styles.formInput} />
      <View style={styles.formToggleRow}><View><Text style={styles.formLabelNoMargin}>重复</Text><Text style={styles.helper}>{repeat ? `每 ${interval || '1'} ${{day:'天',week:'周',month:'月',year:'年'}[unit]}重复` : '不重复'}</Text></View><Pressable onPress={() => setRepeat(!repeat)} style={[styles.switch, repeat && styles.switchOn]}><View style={[styles.switchKnob,repeat && styles.switchKnobOn]} /></Pressable></View>
      {repeat && <View style={styles.recurBox}><Text style={styles.helper}>每隔</Text><View style={styles.recurRow}><TextInput value={interval} onChangeText={setInterval} keyboardType="number-pad" style={[styles.formInput,{width:70,textAlign:'center'}]} />{(['day','week','month','year'] as const).map((item,i) => <Pressable key={item} onPress={() => setUnit(item)} style={[styles.unitChip,unit === item && styles.unitChipActive]}><Text style={[styles.unitText,unit === item && styles.unitTextActive]}>{['天','周','月','年'][i]}</Text></Pressable>)}</View><Text style={styles.formLabel}>结束条件</Text><View style={styles.recurRow}>{(['date','count'] as const).map((item,i) => <Pressable key={item} onPress={() => {setEndType(item); setEndValue(item === 'date' ? dateKey(addDays(anchorDate,7)) : '10');}} style={[styles.unitChip,endType === item && styles.unitChipActive]}><Text style={[styles.unitText,endType === item && styles.unitTextActive]}>{['指定日期','指定次数'][i]}</Text></Pressable>)}</View>{endType === 'date' ? <Pressable style={styles.dateTimeButton} onPress={() => openPicker('recurrenceEnd')}><Text style={styles.dateTimeValue}>{endValue}</Text></Pressable> : <TextInput value={endValue} onChangeText={setEndValue} keyboardType="number-pad" placeholder="重复次数" style={styles.formInput} />}</View>}
      <View style={styles.formToggleRow}><View><Text style={styles.formLabelNoMargin}>提醒</Text><Text style={styles.helper}>{reminder ? ahead ? `提前 ${minutes || '0'} 分钟提醒` : '准时提醒' : '不提醒'}</Text></View><Pressable onPress={() => setReminder(!reminder)} style={[styles.switch,reminder && styles.switchOn]}><View style={[styles.switchKnob,reminder && styles.switchKnobOn]} /></Pressable></View>
      {reminder && <View style={styles.recurBox}><Text style={styles.formLabel}>提醒方式</Text><View style={styles.recurRow}>{[false,true].map((item,i) => <Pressable key={String(item)} onPress={() => setAhead(item)} style={[styles.unitChip,ahead === item && styles.unitChipActive]}><Text style={[styles.unitText,ahead === item && styles.unitTextActive]}>{['准时','提前'][i]}</Text></Pressable>)}</View>{ahead && <TextInput value={minutes} onChangeText={setMinutes} keyboardType="number-pad" placeholder="提醒分钟数" style={styles.formInput} />}</View>}
      <AttachmentField token={token} attachments={allAttachments} busy={busy} progress={progress} onAdd={source => void add(source)} onRemove={remove} />
      <Pressable disabled={busy} onPress={done} style={styles.primary}><Text style={styles.primaryText}>完成</Text></Pressable>
    </ScrollView>
    <DateTimePickerSheet target={picker} value={pickerValue} title={picker === 'startDate' ? '开始日期' : picker === 'startTime' ? '开始时间' : picker === 'endDate' ? '截止日期' : picker === 'endTime' ? '截止时间' : picker === 'recurrenceEnd' ? '重复结束日期' : ''} minimumDate={picker === 'recurrenceEnd' ? anchorDate : undefined} onClear={pickerClearable ? clearPicker : undefined} onChange={setPickerValue} onCancel={() => setPicker(null)} onConfirm={confirmPicker} />
    {mapOpen && <MapPicker visible onClose={() => setMapOpen(false)} onPick={place => {patch({place_name:place.name, latitude:place.latitude, longitude:place.longitude}); setSearchOpen(false);}} />}
  </>;
}
