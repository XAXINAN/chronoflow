import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { api } from '../../shared/services/api';
import { useAppDialog } from '../../shared/components/AppDialog';
import { DateTimePickerSheet } from '../../shared/components/DateTimePickerSheet';
import { styles } from '../../shared/styles/appStyles';
import { accent, ink, muted } from '../../shared/styles/theme';
import { formatChineseDate, localInput, toLocalOffsetString } from '../calendar/schedule';

export type DraftKind = 'event' | 'todo';
export type ImageSource = 'camera' | 'library';
export type RecognizedDraft = { title: string; time: string; notes: string };
type Draft = RecognizedDraft & { selected: boolean };
type Props = { token: string; kind: DraftKind; initialItems?: RecognizedDraft[]; onChooseAnother?: () => void; onBack: () => void; onSaved: () => void; reload: (token: string) => Promise<unknown> };

export function ImageDraftScreen({ token, kind, initialItems = [], onChooseAnother, onBack, onSaved, reload }: Props) {
  const Alert = useAppDialog();
  const [drafts, setDrafts] = useState<Draft[]>(() => initialItems.map(item => ({ ...item, selected: true })));
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'startDate' | 'startTime' | null>(null);
  const [pickerValue, setPickerValue] = useState(new Date());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  function validDate(item: Draft): Date | null {
    if (!item.time.trim()) return null;
    const value = new Date(item.time);
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(item.time) && Number.isFinite(value.getTime()) && localInput(value) === item.time ? value : null;
  }
  async function save() {
    if (pending.current) return;
    const chosen = drafts.filter(item => item.selected);
    if (!chosen.length) { Alert.alert('请选择草稿', '请至少选择一条要添加的内容。'); return; }
    for (const item of chosen) {
      if (!item.title.trim() || (kind === 'event' && !validDate(item)) || (!!item.time && !validDate(item))) {
        Alert.alert('请完善草稿', '请检查所选草稿的名称和日期时间，日程必须填写时间。'); return;
      }
    }
    pending.current = true; setBusy(true); setError('');
    let success = 0;
    const failures: Draft[] = [];
    try {
      for (const item of chosen) {
        if (!alive.current) break;
        const date = validDate(item);
        const body = kind === 'event'
          ? { title: item.title.trim(), start_at: toLocalOffsetString(date!), notes: item.notes.trim() || null, recurrence: null, reminder_minutes: null, attachment_ids: [] }
          : { title: item.title.trim(), due_at: date ? toLocalOffsetString(date) : null, completed: false, attachment_ids: [] };
        try { await api(kind === 'event' ? '/events' : '/todos', token, { method: 'POST', body: JSON.stringify(body) }); success++; }
        catch { failures.push(item); }
      }
      if (!alive.current) return;
      const remaining = drafts.filter(item => !item.selected).concat(failures);
      setDrafts(remaining);
      if (success) { try { await reload(token); } catch { /* 保存成功后稍后可刷新 */ } }
      if (failures.length) setError(`已添加 ${success} 条，${failures.length} 条添加失败，可检查后重试。`);
      else if (remaining.length) setError(`已添加 ${success} 条，其余草稿尚未添加。`);
      else if (success) onSaved();
    } finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  const label = kind === 'event' ? '日程' : '待办';
  if (editing && editingIndex !== null) {
    const date = validDate(editing);
    return <View style={{ flex: 1 }}>
      <View style={styles.formHeader}><Pressable onPress={() => { setEditing(null); setEditingIndex(null); }}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>编辑{label}草稿</Text><Pressable onPress={() => { setDrafts(current => current.map((item, i) => i === editingIndex ? editing : item)); setEditing(null); setEditingIndex(null); }}><Text style={styles.saveText}>完成</Text></Pressable></View>
      <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
        <Text style={styles.formLabel}>{label}名称 <Text style={{ color: '#d43838' }}>*</Text></Text><TextInput value={editing.title} onChangeText={title => setEditing({ ...editing, title })} placeholder={`${label}名称`} maxLength={200} style={styles.formInput} />
        <Text style={styles.formLabel}>日期和时间{kind === 'event' ? ' *' : '（选填）'}</Text><View style={styles.dateTimeRow}>{(['startDate', 'startTime'] as const).map(target => <Pressable key={target} style={styles.dateTimeButton} onPress={() => { setPickerValue(date ?? new Date()); setPickerTarget(target); }}><Text style={styles.dateTimeCaption}>{target === 'startDate' ? '日期' : '时间'}</Text><Text style={styles.dateTimeValue}>{date ? target === 'startDate' ? formatChineseDate(date) : `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : target === 'startDate' ? '选择日期' : '选择时间'}</Text></Pressable>)}</View>
        {kind === 'event' && <><Text style={styles.formLabel}>备注</Text><TextInput value={editing.notes} onChangeText={notes => setEditing({ ...editing, notes })} placeholder="添加一点说明" multiline maxLength={4000} style={[styles.formInput, styles.multiline]} /></>}
      </ScrollView>
      <DateTimePickerSheet target={pickerTarget} title={pickerTarget === 'startDate' ? '选择日期' : '选择时间'} value={pickerValue} onChange={setPickerValue} onCancel={() => setPickerTarget(null)} onConfirm={() => { setEditing({ ...editing, time: localInput(pickerValue) }); setPickerTarget(null); }} />
    </View>;
  }
  return <View style={{ flex: 1 }}>
    <View style={styles.formHeader}><Pressable onPress={onBack} disabled={busy}><Text style={styles.closeText}>返回</Text></Pressable><Text style={styles.formTitle}>识别{label}草稿</Text><View style={{ width: 40 }} /></View>
    <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
      <Text style={styles.helper}>请检查识别结果，编辑并勾选需要添加的内容。</Text>
      {onChooseAnother && <Pressable onPress={onChooseAnother} disabled={busy} accessibilityRole="button" style={{ padding: 14, marginTop: 12, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center' }}><Text>重新选择图片</Text></Pressable>}
      {busy && <ActivityIndicator color={accent} style={{ marginTop: 16 }} />}
      {!!error && <Text accessibilityRole="alert" style={{ color: '#c33', marginTop: 12 }}>{error}</Text>}
      {!drafts.length && <Text style={[styles.helper, { marginTop: 16 }]}>没有识别到可添加的{label}，请尝试其他图片。</Text>}
      {drafts.map((item, index) => <View key={index} style={{ backgroundColor: '#fff', borderRadius: 14, padding: 16, marginTop: 12, flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={() => setDrafts(current => current.map((entry, i) => i === index ? { ...entry, selected: !entry.selected } : entry))} accessibilityRole="checkbox" accessibilityState={{ checked: item.selected }} accessibilityLabel={`选择${item.title || '未命名草稿'}`} style={{ padding: 5 }}><MaterialDesignIcons name={item.selected ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'} size={24} color={item.selected ? accent : muted} /></Pressable>
        <Pressable onPress={() => { setEditingIndex(index); setEditing({ ...item }); }} accessibilityRole="button" accessibilityLabel={`编辑${item.title || '未命名草稿'}`} style={{ flex: 1, marginLeft: 10 }}><Text style={{ color: ink, fontSize: 15, fontWeight: '600' }}>{item.title || '未命名草稿'}</Text><Text style={{ color: muted, fontSize: 12, marginTop: 5 }}>{validDate(item) ? `${formatChineseDate(validDate(item)!)} ${item.time.slice(11)}` : '时间待确认'} · 点击编辑</Text></Pressable><MaterialDesignIcons name="chevron-right" size={22} color={muted} />
      </View>)}
      {!!drafts.length && <Pressable onPress={() => void save()} disabled={busy} accessibilityRole="button" style={{ marginTop: 20, padding: 15, borderRadius: 12, backgroundColor: accent, alignItems: 'center', opacity: busy ? 0.5 : 1 }}><Text style={{ color: '#fff', fontWeight: '600' }}>确认添加所选{label}（{drafts.filter(item => item.selected).length}）</Text></Pressable>}
    </ScrollView>
  </View>;
}
