import * as themeTokens from '../../shared/styles/theme';
import { surface } from '../../shared/styles/theme';
import { EmptyState } from '../../shared/components/EmptyState';
import React, { useMemo } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { EventItem, GroupSummary, TodoItem } from '../../shared/models/api';
import { dateKey, eventAnchor, eventTimeLabel } from './schedule';
import { buildMonthDays, daysWithEvents as collectDaysWithEvents } from './calendarMonth';
import { styles } from '../../shared/styles/appStyles';
import { SourceFilterTrigger } from '../groups/SourceFilterTrigger';
import { contentSourceIdentity, contentSourceLabel } from '../groups/groupIdentity';
import type { ContentSourceFilter } from '../groups/contentSource';
import { groupEventDisplayKey, groupTodoDisplayKey } from '../groups/contentSource';
import { todoDueLabel } from '../todos/todo';

type Props = {
  events: EventItem[];
  currentItems: EventItem[];
  eventSearchResults: EventItem[];
  todoSearchResults: TodoItem[];
  groups: readonly GroupSummary[];
  sourceFilter: ContentSourceFilter;
  onOpenSourceFilter: () => void;
  searchText: string;
  month: Date;
  selected: Date;
  selectedEventIds: Set<number>;
  bulkSelecting: boolean;
  bulkDeleting: boolean;
  setSelected: (date: Date) => void;
  setMonth: (date: Date) => void;
  startEventSelection: (event: EventItem) => void;
  toggleEventSelection: (id: number) => void;
  openEditor: (event?: EventItem) => void;
  openTodo: (todo: TodoItem) => void;
  refreshing: boolean;
  onRefresh: () => void;
};

type EventCardProps = {
  item: EventItem;
  bulkSelecting: boolean;
  bulkDeleting: boolean;
  selected: boolean;
  setSelected: (date: Date) => void;
  setMonth: (date: Date) => void;
  startEventSelection: (event: EventItem) => void;
  toggleEventSelection: (id: number) => void;
  openEditor: (event?: EventItem) => void;
  searchResult?: boolean;
};

function EventCard({ item, bulkSelecting, bulkDeleting, selected, setSelected, setMonth,
  startEventSelection, toggleEventSelection, openEditor, searchResult = false }: EventCardProps) {
  const groupEvent = item.source === 'group';
  const selectable = !groupEvent && bulkSelecting;
  const identity = contentSourceIdentity(item.source, item.group_id);
  const sourceLabel = contentSourceLabel(item.source, item.group_name);
  const recurrenceLabel = item.recurrence
    ? `每${item.recurrence.interval}${({ day: '天', week: '周', month: '月', year: '年' } as const)[item.recurrence.unit]}`
    : groupEvent && item.group_recurring ? '重复日程' : null;

  function open() {
    if (groupEvent) {
      if (!bulkSelecting) openEditor(item);
      return;
    }
    if (bulkSelecting) {
      toggleEventSelection(item.id);
      return;
    }
    const eventDate = eventAnchor(item) ?? new Date();
    setSelected(eventDate);
    setMonth(new Date(eventDate.getFullYear(), eventDate.getMonth(), 1));
    openEditor(item);
  }

  return <Pressable
    onLongPress={groupEvent ? undefined : () => { if (!bulkSelecting) startEventSelection(item); }}
    onPress={open}
    disabled={groupEvent ? bulkSelecting || bulkDeleting : bulkDeleting}
    accessibilityRole={selectable ? 'checkbox' : 'button'}
    accessibilityState={selectable ? { checked: selected } : undefined}
    style={styles.eventCard}
  >
    {selectable && <View style={[styles.checkbox, { marginRight: 9, alignSelf: 'center' }, selected && styles.checked]}>
      {selected && <MaterialDesignIcons name="check" size={15} color={surface} />}
    </View>}
    <View style={[styles.eventRail, { backgroundColor: identity.rail }]} />
    <View style={styles.eventBody}>
      <View style={styles.eventTop}>
        <Text style={styles.eventTime}>{eventTimeLabel(item)}</Text>
        <Text numberOfLines={1} style={[styles.eventSource, { color: identity.text }]}>{sourceLabel}</Text>
      </View>
      <Text numberOfLines={2} style={styles.eventTitle}>{item.title}</Text>
      {item.notes ? <Text style={styles.eventPlace} numberOfLines={1}>{item.notes}</Text> : null}
      {item.place_name ? <Text style={styles.eventPlace}>地点：{item.place_name}</Text> : null}
      {item.address ? <Text style={styles.eventPlace}>详细地址：{item.address}</Text> : null}
      {!searchResult && recurrenceLabel ? <Text style={styles.eventPlace}>
        <MaterialDesignIcons name="repeat" size={13} color={themeTokens.textGray888} />  {recurrenceLabel}
      </Text> : null}
      {(item.attachments?.length ?? 0) > 0 ? <Text style={styles.eventPlace}>
        <MaterialDesignIcons name="paperclip" size={13} color={themeTokens.textGray888} />  {item.attachments?.length} 个附件
      </Text> : null}
    </View>
  </Pressable>;
}

export function CalendarScreen({ events, currentItems, eventSearchResults, todoSearchResults, groups,
  sourceFilter, onOpenSourceFilter, searchText, month, selected, selectedEventIds, bulkSelecting,
  bulkDeleting, setSelected, setMonth, startEventSelection, toggleEventSelection, openEditor,
  openTodo, refreshing, onRefresh }: Props) {
  const days = useMemo(() => buildMonthDays(month), [month]);
  // 一次性算出整月"哪些日期有日程"，避免在 42 个格子内各调用一次 getOccurrences（O(42×N)）。
  const daysWithEvents = useMemo(() => collectDaysWithEvents(events, days), [days, events]);
  const cardProps = { bulkSelecting, bulkDeleting, setSelected, setMonth, startEventSelection, toggleEventSelection, openEditor };
  return <ScrollView contentContainerStyle={styles.calendarContent} alwaysBounceVertical keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeTokens.inkStrong} colors={[themeTokens.inkStrong]} />}>
    {groups.length > 0 && <View style={styles.sourceTriggerRow}><SourceFilterTrigger groups={groups} value={sourceFilter} onPress={onOpenSourceFilter} /></View>}
    {searchText ? <View>
      {eventSearchResults.length > 0 && <View style={styles.searchSectionHeading}><Text style={styles.searchSectionTitle}>日程</Text><Text style={styles.searchCount}>{eventSearchResults.length} 条</Text></View>}
      {eventSearchResults.map(item => <EventCard
        key={groupEventDisplayKey(item)}
        item={item}
        selected={selectedEventIds.has(item.id)}
        searchResult
        {...cardProps}
      />)}
      {todoSearchResults.length > 0 && <View style={styles.searchSectionHeading}><Text style={styles.searchSectionTitle}>待办</Text><Text style={styles.searchCount}>{todoSearchResults.length} 条</Text></View>}
      {todoSearchResults.map(todo => {
        const identity = contentSourceIdentity(todo.source, todo.group_id);
        const sourceLabel = contentSourceLabel(todo.source, todo.group_name);
        const dueLabel = todoDueLabel(todo);
        return <Pressable key={groupTodoDisplayKey(todo)} onPress={() => openTodo(todo)} accessibilityRole="button" style={styles.todoRow}>
          <View style={[styles.todoRowRail, { backgroundColor: identity.rail }]} />
          <View style={[styles.todoCheck, todo.completed && { borderColor: identity.rail, backgroundColor: identity.rail }]}>
            {todo.completed && <MaterialDesignIcons name="check" size={13} color={surface} />}
          </View>
          <View style={styles.todoCardBody}>
            <View style={styles.todoTopLine}>
              {dueLabel ? <Text style={[styles.todoDue, todo.completed && styles.todoDueDone]}>{dueLabel}</Text> : null}
              <Text numberOfLines={1} style={[styles.todoSource, { color: identity.text }, todo.completed && styles.todoSourceDone]}>{sourceLabel}</Text>
            </View>
            <Text style={[styles.todoTitle, todo.completed && styles.todoDone]} numberOfLines={2}>{todo.title}</Text>
          </View>
          <Text style={[styles.searchTodoStatus, { alignSelf: 'center' }]}>{todo.completed ? '已完成' : '未完成'}</Text>
        </Pressable>;
      })}
      {eventSearchResults.length === 0 && todoSearchResults.length === 0 && <EmptyState icon="magnify" label="暂无搜索结果" />}
    </View> : <>
      <View style={styles.monthRow}><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={styles.arrow} accessibilityRole="button" accessibilityLabel="上个月"><MaterialDesignIcons name="chevron-left" size={24} color={themeTokens.textSecondaryMid} /></Pressable><Pressable onPress={() => { setMonth(new Date()); setSelected(new Date()); }} accessibilityRole="button" accessibilityLabel="回到今天"><Text style={styles.monthTitle}>{month.getFullYear()}年 {month.getMonth() + 1}月</Text></Pressable><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={styles.arrow} accessibilityRole="button" accessibilityLabel="下个月"><MaterialDesignIcons name="chevron-right" size={24} color={themeTokens.textSecondaryMid} /></Pressable></View>
      <View style={styles.weekdayRow}>{['一', '二', '三', '四', '五', '六', '日'].map(d => <Text key={d} style={styles.weekday}>{d}</Text>)}</View>
      <View style={styles.calendarGrid}>{days.map((day, idx) => { const inMonth = day.getMonth() === month.getMonth(); const active = dateKey(day) === dateKey(selected); const has = daysWithEvents.has(dateKey(day)); return <Pressable
        key={`${dateKey(day)}-${idx}`}
        onPress={() => { setSelected(day); setMonth(new Date(day.getFullYear(), day.getMonth(), 1)); }}
        style={styles.dayCell}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`${day.getMonth() + 1}月${day.getDate()}日 星期${['日', '一', '二', '三', '四', '五', '六'][day.getDay()]}${has ? '，有日程' : ''}${active ? '，已选中' : ''}`}
      ><View style={[styles.dayNumber, active && styles.dayNumberActive]}><Text style={[styles.dayText, !inMonth && styles.dayTextMuted, active && styles.dayTextActive]}>{day.getDate()}</Text></View>{has && <View style={[styles.dot, active && styles.dotActive]} />}</Pressable>; })}</View>
      <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>{selected.getMonth() + 1}月{selected.getDate()}日</Text><Text style={styles.sectionSub}>{['周日', '周一', '周二', '周三', '周四', '周五', '周六'][selected.getDay()]}</Text></View><View style={styles.sectionActions}><Pressable onPress={() => { const today = new Date(); setSelected(today); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); }} style={styles.todayButton} accessibilityRole="button" accessibilityLabel="跳到今天"><Text style={styles.todayButtonText}>今天</Text></Pressable><Pressable disabled={bulkSelecting} onPress={() => openEditor()} style={[styles.addButton, bulkSelecting && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel="新建日程" accessibilityState={{ disabled: bulkSelecting }}><Text style={styles.addButtonText}><MaterialDesignIcons name="plus" size={15} color={surface} /> 新建</Text></Pressable></View></View>
      {currentItems.length === 0 ? <EmptyState icon="calendar-blank-outline" label="暂无日程" /> : currentItems.map(item => <EventCard
        key={groupEventDisplayKey(item)}
        item={item}
        selected={selectedEventIds.has(item.id)}
        {...cardProps}
      />)}
    </>}
  </ScrollView>;
}
