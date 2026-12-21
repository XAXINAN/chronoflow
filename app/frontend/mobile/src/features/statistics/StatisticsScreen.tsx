import * as themeTokens from '../../shared/styles/theme';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EventItem, TodoItem } from '../../shared/models/api';
import type { UrgencyGroup } from './statistics';
import { ink, muted } from '../../shared/styles/theme';
import { ProportionalBar } from '../../shared/components/ProportionalBar';
import { useStatisticsController } from './useStatisticsController';

type Props = {
  refreshing: boolean; onRefresh: () => void;
  events: EventItem[];
  todos: TodoItem[];
};

export function StatisticsScreen({ events, todos, refreshing, onRefresh }: Props) {
  const { scheduleStats, todoStats, todoGroups } = useStatisticsController(events, todos);

  return (
    <ScrollView contentContainerStyle={styles.content} alwaysBounceVertical refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeTokens.inkStrong} colors={[themeTokens.inkStrong]} />}>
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
  legendRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: themeTokens.surfaceGreenTint4 },
  lastLegendRow: { borderBottomWidth: 0 },
  legendLabel: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  label: { color: ink, fontWeight: '700', fontSize: 13 },
  hint: { color: muted, fontSize: 11, marginLeft: 8 },
  count: { position: 'absolute', right: 0, top: 14, color: ink, fontSize: 12, fontWeight: '600' },
});
