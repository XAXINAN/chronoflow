import * as themeTokens from '../../shared/styles/theme';
import { surface } from '../../shared/styles/theme';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles as appStyles } from '../../shared/styles/appStyles';
import { ink, muted } from '../../shared/styles/theme';

type Props = { onAdd: () => void };

export function WidgetSettingsScreen({ onAdd }: Props) {
  const date = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' });
  return <View style={styles.page}>
    <Text style={styles.label}>效果预览</Text>
    <View style={styles.preview} accessible accessibilityLabel="桌面小组件效果预览">
      <View style={styles.header}>
        <View><Text style={styles.today}>今天</Text><Text style={styles.date}>{date}</Text></View>
        <View style={styles.tabs}><View style={styles.activeTab}><Text style={styles.activeTabText}>日程 2</Text></View><Text style={styles.inactiveTabText}>待办 1</Text></View>
      </View>
      <View style={styles.items}>
        <View style={styles.item}><Text style={styles.time}>09:00</Text><Text style={styles.event} numberOfLines={1}>项目会议</Text><MaterialDesignIcons name="chevron-right" size={18} color={themeTokens.textMutedSoft} /></View>
        <View style={styles.item}><Text style={styles.time}>14:00</Text><Text style={styles.event} numberOfLines={1}>整理资料</Text><MaterialDesignIcons name="chevron-right" size={18} color={themeTokens.textMutedSoft} /></View>
      </View>
    </View>
    <Text style={styles.description}>在手机桌面查看日程、勾选待办。</Text>
    <Pressable accessibilityRole="button" onPress={onAdd} style={[appStyles.primary, styles.button]}><Text style={appStyles.primaryText}>添加到桌面</Text></Pressable>
  </View>;
}

const styles = StyleSheet.create({
  page: { paddingTop: 17 },
  label: { color: ink, fontSize: 13, fontWeight: '700', marginLeft: 3, marginBottom: 10 },
  preview: { backgroundColor: themeTokens.surfaceGreenTintSoft, borderRadius: 24, borderWidth: 1, borderColor: themeTokens.borderGreenTint2, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, minHeight: 158 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  today: { color: themeTokens.inkGreenDark, fontSize: 16, fontWeight: '700' },
  date: { color: themeTokens.textOliveMuted, fontSize: 10, marginTop: 2 },
  tabs: { flexDirection: 'row', alignItems: 'center', backgroundColor: themeTokens.borderGreenTint3, borderRadius: 20, padding: 2 },
  activeTab: { backgroundColor: surface, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4 },
  activeTabText: { color: themeTokens.inkGreenDeep, fontSize: 11 },
  inactiveTabText: { color: themeTokens.textOliveMuted, fontSize: 11, paddingHorizontal: 10 },
  items: { flex: 1, justifyContent: 'center', paddingTop: 6 },
  item: { minHeight: 35, flexDirection: 'row', alignItems: 'center', gap: 10 },
  time: { width: 38, color: themeTokens.textOliveMuted, fontSize: 11 },
  event: { flex: 1, color: themeTokens.inkGreenDeep, fontSize: 14, fontWeight: '600' },
  description: { color: muted, fontSize: 13, lineHeight: 20, marginTop: 14, marginHorizontal: 3 },
  button: { marginTop: 22 },
});
