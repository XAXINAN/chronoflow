import { EmptyState } from '../../shared/components/EmptyState';
import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { dateKey, getOccurrences } from './schedule';
import { styles } from '../../shared/styles/appStyles';

type Props = {
  events: EventItem[]; currentItems: EventItem[]; eventSearchResults: EventItem[]; todoSearchResults: TodoItem[];
  searchText: string; month: Date; selected: Date; selectedEventIds: Set<number>;
  bulkSelecting: boolean; bulkDeleting: boolean;
  setSelected: (date: Date) => void; setMonth: (date: Date) => void;
  startEventSelection: (event: EventItem) => void; toggleEventSelection: (id: number) => void;
  openEditor: (event?: EventItem) => void;
  refreshing: boolean; onRefresh: () => void;
};

export function CalendarScreen({ events, currentItems, eventSearchResults, todoSearchResults, searchText,
  month, selected, selectedEventIds, bulkSelecting, bulkDeleting, setSelected, setMonth,
  startEventSelection, toggleEventSelection, openEditor, refreshing, onRefresh }: Props) {
  // 6 周 × 7 天：固定 42 格，保证月视图高度稳定。
  const DAY_CELLS = 42;
  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: DAY_CELLS }, (_, i) => new Date(month.getFullYear(), month.getMonth(), 1 - offset + i));
  }, [month]);
  // 一次性算出整月"哪些日期有日程"，避免在 42 个格子内各调用一次 getOccurrences（O(42×N)）。
  const daysWithEvents = useMemo(() => {
    const set = new Set<string>();
    for (const day of days) {
      if (getOccurrences(events, day).length > 0) set.add(dateKey(day));
    }
    return set;
  }, [days, events]);
  return (<ScrollView contentContainerStyle={styles.calendarContent} alwaysBounceVertical refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#242424" colors={["#242424"]} />}>
      {searchText ? <View>
        {eventSearchResults.length > 0 && <View style={styles.searchSectionHeading}><Text style={styles.searchSectionTitle}>日程</Text><Text style={styles.searchCount}>{eventSearchResults.length} 条</Text></View>}
        {eventSearchResults.map(item => <Pressable key={`event-${item.id}`} onLongPress={() => { if (!bulkSelecting) startEventSelection(item); }} onPress={() => { if (bulkSelecting) { toggleEventSelection(item.id); return; } const eventDate = new Date(item.start_at); setSelected(eventDate); setMonth(new Date(eventDate.getFullYear(), eventDate.getMonth(), 1)); openEditor(item); }} disabled={bulkDeleting} accessibilityRole={bulkSelecting ? "checkbox" : "button"} accessibilityState={bulkSelecting ? { checked: selectedEventIds.has(item.id) } : undefined} style={styles.eventCard}>{bulkSelecting && <View style={[styles.checkbox, { marginRight: 12 }, selectedEventIds.has(item.id) && styles.checked]}>{selectedEventIds.has(item.id) && <MaterialDesignIcons name="check" size={15} color="#ffffff" />}</View>}<View style={styles.eventRail}/><View style={styles.eventBody}><View style={styles.eventTop}><Text style={styles.searchMeta}>{new Date(item.start_at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>{<Text style={styles.searchMeta}>{item.recurrence ? '重复日程' : '单次日程'}</Text>}</View><Text style={styles.eventTitle}>{item.title}</Text>{item.notes ? <Text style={styles.eventPlace} numberOfLines={1}>{item.notes}</Text> : null}{item.place_name ? <Text style={styles.eventPlace}>地点：{item.place_name}</Text> : null}{item.address ? <Text style={styles.eventPlace}>详细地址：{item.address}</Text> : null}{item.attachments && item.attachments.length > 0 ? <Text style={styles.eventPlace}><MaterialDesignIcons name="paperclip" size={13} color="#888888" />  {item.attachments.length} 个附件</Text> : null}</View></Pressable>)}
        {todoSearchResults.length > 0 && <View style={styles.searchSectionHeading}><Text style={styles.searchSectionTitle}>待办</Text><Text style={styles.searchCount}>{todoSearchResults.length} 条</Text></View>}
        {todoSearchResults.map(todo => <View key={`todo-${todo.id}`} style={styles.todoRow}><View style={[styles.checkbox, todo.completed && styles.checked]}>{todo.completed && <MaterialDesignIcons name="check" size={15} color="#ffffff" />}</View><Text style={[styles.todoTitle, todo.completed && styles.todoDone]}>{todo.title}</Text><Text style={styles.searchTodoStatus}>{todo.completed ? '已完成' : '未完成'}</Text></View>)}
        {eventSearchResults.length === 0 && todoSearchResults.length === 0 && <EmptyState icon="magnify" label="暂无搜索结果" />}
      </View> : <>
      <View style={styles.monthRow}><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={styles.arrow} accessibilityRole="button" accessibilityLabel="上个月"><MaterialDesignIcons name="chevron-left" size={24} color="#666666" /></Pressable><Pressable onPress={() => { setMonth(new Date()); setSelected(new Date()); }} accessibilityRole="button" accessibilityLabel="回到今天"><Text style={styles.monthTitle}>{month.getFullYear()}年 {month.getMonth() + 1}月</Text></Pressable><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={styles.arrow} accessibilityRole="button" accessibilityLabel="下个月"><MaterialDesignIcons name="chevron-right" size={24} color="#666666" /></Pressable></View>
      <View style={styles.weekdayRow}>{['一', '二', '三', '四', '五', '六', '日'].map(d => <Text key={d} style={styles.weekday}>{d}</Text>)}</View>
      <View style={styles.calendarGrid}>{days.map((day, idx) => { const inMonth = day.getMonth() === month.getMonth(); const active = dateKey(day) === dateKey(selected); const has = daysWithEvents.has(dateKey(day)); return <Pressable
        key={`${dateKey(day)}-${idx}`}
        onPress={() => { setSelected(day); setMonth(new Date(day.getFullYear(), day.getMonth(), 1)); }}
        style={styles.dayCell}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`${day.getMonth() + 1}月${day.getDate()}日 星期${['日', '一', '二', '三', '四', '五', '六'][day.getDay()]}${has ? '，有日程' : ''}${active ? '，已选中' : ''}`}
      ><View style={[styles.dayNumber, active && styles.dayNumberActive]}><Text style={[styles.dayText, !inMonth && styles.dayTextMuted, active && styles.dayTextActive]}>{day.getDate()}</Text></View>{has && <View style={[styles.dot, active && styles.dotActive]} />}</Pressable>; })}</View>
      <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>{selected.getMonth() + 1}月{selected.getDate()}日</Text><Text style={styles.sectionSub}>{['周日', '周一', '周二', '周三', '周四', '周五', '周六'][selected.getDay()]}</Text></View><View style={styles.sectionActions}><Pressable onPress={() => { const today = new Date(); setSelected(today); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); }} style={styles.todayButton} accessibilityRole="button" accessibilityLabel="跳到今天"><Text style={styles.todayButtonText}>今天</Text></Pressable><Pressable disabled={bulkSelecting} onPress={() => openEditor()} style={[styles.addButton, bulkSelecting && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel="新建日程" accessibilityState={{ disabled: bulkSelecting }}><Text style={styles.addButtonText}><MaterialDesignIcons name="plus" size={15} color="#ffffff" /> 新建</Text></Pressable></View></View>
      {currentItems.length === 0 ? <EmptyState icon="calendar-blank-outline" label="暂无日程" /> : currentItems.map(item => <Pressable key={item.id} onLongPress={() => { if (!bulkSelecting) startEventSelection(item); }} onPress={() => bulkSelecting ? toggleEventSelection(item.id) : openEditor(item)} disabled={bulkDeleting} accessibilityRole={bulkSelecting ? "checkbox" : "button"} accessibilityState={bulkSelecting ? { checked: selectedEventIds.has(item.id) } : undefined} style={styles.eventCard}>{bulkSelecting && <View style={[styles.checkbox, { marginRight: 12 }, selectedEventIds.has(item.id) && styles.checked]}>{selectedEventIds.has(item.id) && <MaterialDesignIcons name="check" size={15} color="#ffffff" />}</View>}<View style={styles.eventRail} /><View style={styles.eventBody}><View style={styles.eventTop}><Text style={styles.eventTime}>{new Date(item.start_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>{<Text style={styles.eventTag}>{item.recurrence ? '重复日程' : '日程'}</Text>}</View><Text style={styles.eventTitle}>{item.title}</Text>{item.notes ? <Text style={styles.eventPlace} numberOfLines={1}>{item.notes}</Text> : null}{item.place_name ? <Text style={styles.eventPlace}>地点：{item.place_name}</Text> : null}{item.address ? <Text style={styles.eventPlace}>详细地址：{item.address}</Text> : null}{item.recurrence ? <Text style={styles.eventPlace}><MaterialDesignIcons name="repeat" size={13} color="#888888" />  每{item.recurrence.interval}{({ day: '天', week: '周', month: '月', year: '年' } as const)[item.recurrence.unit]}</Text> : null}</View></Pressable>)}
      </>}
    </ScrollView>);
}
