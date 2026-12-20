import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { styles as appStyles } from '../../shared/styles/appStyles';
import { DateTimePickerSheet } from '../../shared/components/DateTimePickerSheet';
import { eventTimeInRange, todoTimeInRange } from './calendarRangeFilter';

type Props = { refreshing: boolean; onRefresh: () => void; events: EventItem[]; todos: TodoItem[]; busy: boolean; onAdd: (events: EventItem[], todos: TodoItem[]) => Promise<boolean> };
export function SystemCalendarSettingsScreen({ events, todos, busy, onAdd, refreshing, onRefresh }: Props) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);
  const [picker, setPicker] = useState<'start' | 'end' | null>(null);
  const [draft, setDraft] = useState(new Date());
  const label = (date: Date | null, fallback: string) => date ? `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}` : fallback;
  const openPicker = (target: 'start' | 'end') => { setDraft((target === 'start' ? start : end) ?? new Date()); setPicker(target); };
  const items = useMemo(() => [
    ...events.map(item => ({ key: `event:${item.id}`, title: item.title, time: eventTimeInRange(item, start, end), kind: '日程' })),
    ...todos.map(item => ({ key: `todo:${item.id}`, title: item.title, time: todoTimeInRange(item, start, end), kind: '待办' })),
  ].filter(item => item.time !== null && item.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity)), [events, todos, query, start, end]);
  const allSelected = items.length > 0 && items.every(item => selected.has(item.key));
  return <View style={s.page}>
    <TextInput value={query} onChangeText={setQuery} placeholder="搜索日程和待办" style={s.search} />
    <View style={s.range}>
      <Pressable accessibilityRole="button" accessibilityLabel="选择开始日期" onPress={() => openPicker('start')} style={s.rangeButton}><Text style={s.rangeText}>{label(start, '开始日期')}</Text></Pressable>
      <Text style={s.rangeDash}>至</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="选择结束日期" onPress={() => openPicker('end')} style={s.rangeButton}><Text style={s.rangeText}>{label(end, '结束日期')}</Text></Pressable>
      {(start || end) && <Pressable accessibilityRole="button" accessibilityLabel="清除日期筛选" onPress={() => { setStart(null); setEnd(null); setSelected(new Set()); }} hitSlop={8}><MaterialDesignIcons name="close-circle-outline" size={21} color="#777" /></Pressable>}
    </View>
    {items.length > 0 && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: allSelected }} style={s.selectAll} onPress={() => setSelected(current => { const next = new Set(current); for (const item of items) { if (allSelected) next.delete(item.key); else next.add(item.key); } return next; })}><Text style={s.selectText}>全选</Text><MaterialDesignIcons name={allSelected ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color="#333333" /></Pressable>}
    <FlatList alwaysBounceVertical refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#242424" colors={["#242424"]} />} data={items} keyExtractor={item => item.key} keyboardShouldPersistTaps="handled" renderItem={({ item }) => <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected.has(item.key) }} onPress={() => setSelected(current => { const next = new Set(current); if (next.has(item.key)) next.delete(item.key); else next.add(item.key); return next; })} style={s.row}>
      <View style={{ flex: 1 }}><Text style={s.title}>{item.title}</Text><Text style={s.meta}>{item.kind} · {item.time !== null && Number.isFinite(item.time) ? new Date(item.time).toLocaleString('zh-CN', { hour12: false }) : '无日期'}</Text></View>
      <MaterialDesignIcons name={selected.has(item.key) ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color="#333333" />
    </Pressable>} ListEmptyComponent={<Text style={s.meta}>暂无内容</Text>} />
    <View style={s.footer}><Pressable disabled={busy || selected.size === 0} style={[appStyles.primary, { opacity: busy || selected.size === 0 ? 0.5 : 1 }]} onPress={() => { void onAdd(events.filter(item => selected.has(`event:${item.id}`)), todos.filter(item => selected.has(`todo:${item.id}`))).then(ok => { if (ok) setSelected(new Set()); }); }}><Text style={appStyles.primaryText}>{busy ? '添加中…' : '添加到系统日历'}</Text></Pressable></View>
    <DateTimePickerSheet target={picker ? 'startDate' : null} title={picker === 'start' ? '开始日期' : '结束日期'} value={draft} onChange={setDraft} onCancel={() => setPicker(null)} onConfirm={() => {
      const day = new Date(draft.getFullYear(), draft.getMonth(), draft.getDate());
      if (picker === 'start') { setStart(day); if (end && day > end) setEnd(day); }
      if (picker === 'end') { setEnd(day); if (start && day < start) setStart(day); }
      setSelected(new Set()); setPicker(null);
    }} />
  </View>;
}
const s = StyleSheet.create({ page: { flex: 1, paddingHorizontal: 16, paddingTop: 16 }, search: { backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 14, height: 46, color: '#222' }, range: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }, rangeButton: { flex: 1, backgroundColor: '#fff', borderRadius: 12, height: 42, justifyContent: 'center', paddingHorizontal: 14 }, rangeText: { color: '#333', fontSize: 14 }, rangeDash: { color: '#777', fontSize: 14 }, selectAll: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 }, selectText: { color: '#333', fontSize: 14 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ddd' }, title: { color: '#222', fontSize: 15 }, meta: { color: '#777', fontSize: 12, marginTop: 5 }, footer: { paddingVertical: 16 } });
