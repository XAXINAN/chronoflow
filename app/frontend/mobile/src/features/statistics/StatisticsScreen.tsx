import React, { useEffect, useMemo, useState } from 'react';
import { AppState, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EventItem, TodoItem } from '../../shared/models/api';
import { getScheduleUrgencyStats, nextUrgencyRefreshAt } from './statistics';
import type { UrgencyGroup } from './statistics';
import { ink, muted, urgencyColors } from '../../shared/styles/theme';
import { ProportionalBar } from '../../shared/components/ProportionalBar';

type Props = {
  refreshing: boolean; onRefresh: () => void;
  events: EventItem[];
  todos: TodoItem[];
};

// 兜底刷新间隔：即使没有命中换档时刻，也最多 15 分钟校正一次（设备休眠导致的定时器漂移）。
const MAX_REFRESH_MS = 15 * 60_000;
// 边界过去后再多等 1 秒，确保重算时剩余时间已经跨过边界。
const BOUNDARY_PADDING_MS = 1_000;
const MIN_REFRESH_MS = 1_000;

export function StatisticsScreen({ events, todos, refreshing, onRefresh }: Props) {
  const [now, setNow] = useState(() => Date.now());

  // 紧急程度只取决于当前时间：到时间边界、回到前台时都必须重算，
  // 不能只在 events 引用变化时计算（否则停留在页面上数字会一直不动）。
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (!active) return;
      const current = Date.now();
      setNow(current);
      const boundary = nextUrgencyRefreshAt(events, current);
      const delay = boundary == null
        ? MAX_REFRESH_MS
        : Math.min(MAX_REFRESH_MS, Math.max(MIN_REFRESH_MS, boundary - current + BOUNDARY_PADDING_MS));
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(arm, delay);
    };
    arm();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') arm(); });
    return () => {
      active = false;
      if (timer !== null) clearTimeout(timer);
      subscription.remove();
    };
  }, [events]);

  const scheduleStats = useMemo(() => getScheduleUrgencyStats(events, now), [events, now]);
  const todoStats = useMemo(() => ({
    total: todos.length,
    incomplete: todos.filter(todo => !todo.completed).length,
    complete: todos.filter(todo => todo.completed).length,
  }), [todos]);

  const todoGroups = [
    { id: 'incomplete', label: '未完成', count: todoStats.incomplete, color: '#E99B36' },
    { id: 'complete', label: '已完成', count: todoStats.complete, color: '#35A879' },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content} alwaysBounceVertical refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#242424" colors={["#242424"]} />}>
      <SectionTitle title="日程统计" total={scheduleStats.total} />
      <View style={styles.card}>
        <ProportionalBar
          total={scheduleStats.total}
          segments={scheduleStats.groups.map(group => ({ id: group.id, value: group.count, color: group.color }))}
        />
        {scheduleStats.groups.map((group, index) => (
          <ScheduleLegend key={group.id} group={group} total={scheduleStats.total} last={index === scheduleStats.groups.length - 1} />
        ))}
      </View>
      <Text style={styles.note}>重复日程按下一次未跳过的时间统计。</Text>

      <SectionTitle title="待办统计" total={todoStats.total} />
      <View style={styles.card}>
        <ProportionalBar
          total={todoStats.total}
          segments={todoGroups.map(group => ({ id: group.id, value: group.count, color: group.color }))}
        />
        {todoGroups.map((group, index) => (
          <View key={group.id} style={[styles.legendRow, index === todoGroups.length - 1 && styles.lastLegendRow]}>
            <View style={styles.legendLabel}>
              <View style={[styles.dot, { backgroundColor: group.color }]} />
              <Text style={styles.label}>{group.label}</Text>
            </View>
            <Text style={styles.count}>{group.count} 项 · {percentage(group.count, todoStats.total)}%</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function SectionTitle({ title, total }: { title: string; total: number }) {
  return <Text style={styles.sectionTitle}>{title} · {total} 项</Text>;
}

function ScheduleLegend({ group, total, last }: { group: UrgencyGroup; total: number; last: boolean }) {
  return (
    <View style={[styles.legendRow, last && styles.lastLegendRow]}>
      <View style={styles.legendLabel}>
        <View style={[styles.dot, { backgroundColor: group.color }]} />
        <Text style={styles.label}>{group.label}</Text>
        <Text style={styles.hint}>{group.hint}</Text>
      </View>
      <Text style={styles.count}>{group.count} 项 · {percentage(group.count, total)}%</Text>
    </View>
  );
}

const percentage = (count: number, total: number) => total ? Math.round(count / total * 100) : 0;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 28 },
  intro: { color: muted, fontSize: 13, lineHeight: 20, marginBottom: 22 },
  sectionTitle: { color: ink, fontSize: 18, fontWeight: '700', marginBottom: 10, marginLeft: 2 },
  card: { backgroundColor: 'white', borderRadius: 20, paddingHorizontal: 17, paddingVertical: 8, marginBottom: 12 },
  note: { color: muted, fontSize: 11, lineHeight: 17, marginBottom: 23 },
  legendRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f0f1ed' },
  lastLegendRow: { borderBottomWidth: 0 },
  legendLabel: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  label: { color: ink, fontWeight: '700', fontSize: 13 },
  hint: { color: muted, fontSize: 11, marginLeft: 8 },
  count: { position: 'absolute', right: 0, top: 14, color: ink, fontSize: 12, fontWeight: '600' },
});
