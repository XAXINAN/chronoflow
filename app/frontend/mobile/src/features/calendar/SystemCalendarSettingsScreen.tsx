import * as themeTokens from '../../shared/styles/theme';
import { surface, accent } from '../../shared/styles/theme';
import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { EventItem, TodoItem } from '../../shared/models/api';
import {
  clearSystemCalendarEvents,
  requestSystemCalendarPermission,
  setSystemCalendarEnabled,
  systemCalendarAvailable,
  systemCalendarEnabled,
} from './systemCalendar';

type Props = {
  refreshing: boolean;
  onRefresh: () => void;
  events: EventItem[];
  todos: TodoItem[];
  busy: boolean;
  onAdd: (events: EventItem[], todos: TodoItem[]) => Promise<boolean>;
};

/**
 * 系统日历同步的开关页面（专用本地日历「时纪流」）。
 * 开启申请权限并对账时间窗内的个人日程；关闭删除专用日历。
 */
export function SystemCalendarSettingsScreen({ busy, onAdd }: Props) {
  const Alert = useAppDialog();
  const [enabled, setEnabled] = useState(false);
  const [toggling, setToggling] = useState(false);
  const available = systemCalendarAvailable();

  useEffect(() => {
    void systemCalendarEnabled().then(setEnabled).catch(() => {});
  }, []);

  async function toggle(next: boolean) {
    if (toggling || !available) return;
    setToggling(true);
    try {
      if (next) {
        if (!(await requestSystemCalendarPermission())) {
          Alert.alert('需要日历权限', '请在系统设置中允许访问日历。', [
            { text: '取消', style: 'cancel' },
            { text: '打开系统设置', onPress: () => { void Linking.openSettings().catch(() => {}); } },
          ]);
          return;
        }
        const ok = await onAdd([], []);
        if (ok) setEnabled(true);
      } else {
        await setSystemCalendarEnabled(false);
        await clearSystemCalendarEvents();
        setEnabled(false);
      }
    } finally {
      setToggling(false);
    }
  }

  return <View style={s.page}>
    <View style={s.card}>
      <View style={s.row}>
        <View style={s.text}>
          <Text style={s.label}>同步到系统日历</Text>
          <Text style={s.hint}>只把个人日程写入专用本地日历「时纪流」，范围最近 30 天至未来 180 天，单次最多 800 条；关闭会删除该专用日历。</Text>
        </View>
        <Switch
          value={enabled}
          disabled={!available || busy || toggling}
          onValueChange={value => { void toggle(value); }}
          trackColor={{ false: themeTokens.borderSoftGreen, true: themeTokens.textMutedGreen }}
          thumbColor={enabled ? accent : surface}
          accessibilityLabel="同步到系统日历开关"
        />
      </View>
    </View>
    {!available && <Text style={s.warning}>当前版本暂不支持同步到系统日历。</Text>}
  </View>;
}

const s = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  card: { backgroundColor: surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1 },
  label: { color: themeTokens.ink, fontSize: 15 },
  hint: { color: themeTokens.textLabelMuted, fontSize: 12, marginTop: 5, lineHeight: 18 },
  warning: { color: themeTokens.textLabelMuted, fontSize: 12, marginTop: 12 },
});
