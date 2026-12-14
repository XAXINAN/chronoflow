import React from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { accent, ink, line, muted, success } from '../../shared/styles/theme';

type Props = {
  available: boolean;
  enabled: boolean;
  busy: boolean;
  running: boolean;
  overlayPermission: boolean;
  usageAccess: boolean;
  notificationsAllowed: boolean;
  itemCount: number;
  onToggle: (value: boolean) => Promise<boolean>;
  onRequestOverlay: () => Promise<boolean>;
  onRequestUsage: () => Promise<boolean>;
  onRequestNotification: () => Promise<boolean>;
};

function PermissionRow({ label, hint, granted, onPress }: { label: string; hint: string; granted: boolean; onPress: () => void }) {
  return <View style={styles.permissionRow}>
    <View style={styles.permissionText}>
      <Text style={styles.permissionLabel}>{label}</Text>
      <Text style={styles.permissionHint}>{hint}</Text>
    </View>
    <Pressable onPress={onPress} style={[styles.permissionButton, granted && styles.permissionButtonGranted]} accessibilityRole="button" accessibilityLabel={granted ? `${label}已授权` : `去授权${label}`}>
      <Text style={[styles.permissionButtonText, granted && styles.permissionButtonTextGranted]}>{granted ? '已授权' : '去授权'}</Text>
    </Pressable>
  </View>;
}

export function TaskBarSettingsScreen(props: Props) {
  const android = Platform.OS === 'android';
  return <View style={styles.page}>
    <View style={styles.heroCard}>
      <View style={{ flex: 1 }}>
        <Text style={styles.heroTitle}>顶部任务条</Text>
        <Text style={styles.heroBody}>把个人与组织的日程、待办合并成一条悬浮在桌面顶部的五色任务条。</Text>
      </View>
      <Switch
        value={props.enabled}
        disabled={!props.available || props.busy || !android}
        onValueChange={value => void props.onToggle(value)}
        trackColor={{ false: '#d9dcd6', true: '#9eaaa0' }}
        thumbColor={props.enabled ? accent : '#ffffff'}
      />
    </View>

    {!android && <Text style={styles.warning}>iOS 暂不提供通用悬浮窗；后续会通过系统实时活动/通知卡实现。</Text>}
    {android && !props.available && <Text style={styles.warning}>当前安装包没有任务条原生模块。请安装最新 Android 开发包，Expo Go 不支持。</Text>}

    <Text style={styles.sectionTitle}>当前状态</Text>
    <View style={styles.card}>
      <View style={styles.statusRow}><Text style={styles.statusLabel}>任务条</Text><Text style={[styles.statusValue, props.running && styles.ok]}>{props.running ? '运行中' : props.enabled ? '等待权限' : '已关闭'}</Text></View>
      <View style={styles.statusRow}><Text style={styles.statusLabel}>可显示事项</Text><Text style={styles.statusValue}>{props.itemCount} 项</Text></View>
      <View style={[styles.statusRow, styles.lastRow]}><Text style={styles.statusLabel}>五色规则</Text><Text style={styles.statusValue}>紧急 / 较急 / 近期 / 计划中 / 远期</Text></View>
    </View>

    <Text style={styles.sectionTitle}>必要权限</Text>
    <View style={styles.card}>
      <PermissionRow
        label="悬浮窗"
        hint="允许任务条显示在桌面和其他 App 上方"
        granted={props.overlayPermission}
        onPress={() => void props.onRequestOverlay()}
      />
      <PermissionRow
        label="通知权限"
        hint="用于常驻前台服务，防止划掉后台后任务条一起消失"
        granted={props.notificationsAllowed}
        onPress={() => void props.onRequestNotification()}
      />
      <PermissionRow
        label="使用情况访问"
        hint="用于判断当前在桌面还是其他 App；不授权也能用，但不会自动收成细条"
        granted={props.usageAccess}
        onPress={() => void props.onRequestUsage()}
      />
    </View>

    <Text style={styles.sectionTitle}>怎么用</Text>
    <View style={styles.card}>
      <Text style={styles.helpLine}>• 桌面显示完整胶囊，点一下展开任务卡。</Text>
      <Text style={styles.helpLine}>• 五色只表示距离现在的时间，点任一颜色切换该分组。</Text>
      <Text style={styles.helpLine}>• 待办点右侧圆圈完成；日程点整行回到 App 查看。</Text>
      <Text style={styles.helpLine}>• 组织事项会带“组织”标记，不会和个人事项混在一起。</Text>
      <Text style={[styles.helpLine, styles.lastRow]}>• 划掉最近任务后，前台服务会尽量保活；若手机仍清理后台，重新打开 App 会自动恢复。</Text>
    </View>

    <Text style={styles.sectionTitle}>机型提示</Text>
    <View style={styles.card}>
      <Text style={styles.helpLine}>华为 / 荣耀：在系统设置中允许“自启动”“关联启动”和“后台活动”。</Text>
      <Text style={styles.helpLine}>小米：关闭“省电策略”对时纪流的限制，并允许后台弹出界面。</Text>
      <Text style={[styles.helpLine, styles.lastRow]}>OPPO / vivo / 三星：允许自启动和后台运行；若胶囊被系统隐藏，重新打开一次任务条开关。</Text>
    </View>

      <Text style={styles.footer}>任务条会在本机保存日程与待办摘要，并可能按系统通知设置显示在锁屏。使用情况访问只用于判断当前是否在桌面或其他应用；关闭开关会停止服务并清理本地快照。</Text>
  </View>;
}

const styles = StyleSheet.create({
  page: { paddingBottom: 28 },
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 20, backgroundColor: '#fff' },
  heroTitle: { color: ink, fontSize: 18, fontWeight: '700' },
  heroBody: { color: muted, fontSize: 12, lineHeight: 19, marginTop: 5 },
  warning: { color: '#9a5b20', backgroundColor: '#fff5e8', borderRadius: 12, padding: 12, fontSize: 12, lineHeight: 18, marginTop: 12 },
  sectionTitle: { color: ink, fontSize: 13, fontWeight: '700', marginTop: 22, marginBottom: 9 },
  card: { backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 16 },
  statusRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, gap: 16 },
  lastRow: { borderBottomWidth: 0 },
  statusLabel: { color: ink, fontSize: 13 },
  statusValue: { color: muted, fontSize: 12, flexShrink: 1, textAlign: 'right' },
  ok: { color: success, fontWeight: '700' },
  permissionRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  permissionText: { flex: 1 },
  permissionLabel: { color: ink, fontSize: 13, fontWeight: '600' },
  permissionHint: { color: muted, fontSize: 10.5, lineHeight: 16, marginTop: 3 },
  permissionButton: { minWidth: 60, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  permissionButtonGranted: { backgroundColor: '#eef2ed' },
  permissionButtonText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  permissionButtonTextGranted: { color: success },
  helpLine: { color: '#5f665f', fontSize: 12, lineHeight: 20, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  footer: { color: '#989d97', fontSize: 10.5, lineHeight: 17, marginTop: 18, paddingHorizontal: 2 },
});
