import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import * as theme from '../../shared/styles/theme';

const features = [
  { icon: 'calendar-check-outline', title: '日程与待办', description: '记录计划，安排每天的重要事项' },
  { icon: 'bell-outline', title: '提醒通知', description: '为重要事项设置提醒' },
  { icon: 'map-marker-outline', title: '地图选点', description: '为日程添加地点' },
  { icon: 'sync', title: '跨设备同步', description: '登录账号，同步日程与待办' },
] as const;

export function MemberPage() {
  return <>
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <View style={styles.heroIcon}><MaterialDesignIcons name="crown-outline" size={25} color={theme.surface} /></View>
        <Text style={styles.heroTag}>当前免费</Text>
      </View>
      <Text style={styles.heroTitle}>用心安排每一天</Text>
      <Text style={styles.heroDescription}>目前所有功能均免费，无需开通会员。</Text>
    </View>

    <View style={styles.heading}>
      <Text style={styles.headingTitle}>可以使用的功能</Text>
      <Text style={styles.headingHint}>随时记录，轻松安排</Text>
    </View>
    <View style={styles.card}>
      {features.map((feature, index) => <View key={feature.title} style={[styles.row, index === features.length - 1 && styles.lastRow]}>
        <View style={styles.featureIcon}><MaterialDesignIcons name={feature.icon} size={21} color={theme.inkSoft} /></View>
        <View style={styles.featureText}>
          <Text style={styles.featureTitle}>{feature.title}</Text>
          <Text style={styles.featureDescription}>{feature.description}</Text>
        </View>
        <Text style={styles.featureTag}>免费</Text>
      </View>)}
    </View>
  </>;
}

const styles = StyleSheet.create({
  hero: { backgroundColor: theme.inkGreenDeep, borderRadius: 22, padding: 22, marginTop: 3 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: theme.textDeepMuted, alignItems: 'center', justifyContent: 'center' },
  heroTag: { color: theme.inkGreenDeep, backgroundColor: theme.surfaceGreenTint, overflow: 'hidden', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, fontSize: 11, fontWeight: '700' },
  heroTitle: { color: theme.surface, fontSize: 22, fontWeight: '700', marginTop: 24 },
  heroDescription: { color: theme.borderDisabled, fontSize: 13, lineHeight: 21, marginTop: 8 },
  heading: { marginTop: 25, marginBottom: 11, marginHorizontal: 3 },
  headingTitle: { color: theme.ink, fontSize: 15, fontWeight: '700' },
  headingHint: { color: theme.muted, fontSize: 12, marginTop: 5 },
  card: { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, borderRadius: 20, paddingHorizontal: 15 },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.line },
  lastRow: { borderBottomWidth: 0 },
  featureIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: theme.surfaceGreenTint, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  featureText: { flex: 1, paddingVertical: 12 },
  featureTitle: { color: theme.ink, fontSize: 14, fontWeight: '600' },
  featureDescription: { color: theme.muted, fontSize: 11, lineHeight: 17, marginTop: 4 },
  featureTag: { color: theme.successDark, fontSize: 12, fontWeight: '600', marginLeft: 8 },
});
