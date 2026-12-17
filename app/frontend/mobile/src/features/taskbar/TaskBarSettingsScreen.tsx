import React from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { accent, ink, line, muted, success } from '../../shared/styles/theme';

type AbilityLevel = '必需' | '建议' | '可选';

type Props = {
  available: boolean;
  desktopEnabled: boolean;
  statusEnabled: boolean;
  busy: boolean;
  running: boolean;
  overlayPermission: boolean;
  usageAccess: boolean;
  notificationsAllowed: boolean;
  lockScreenHideTitles: boolean;
  pendingCount: number;
  onToggleDesktop: (value: boolean) => Promise<boolean>;
  onToggleStatus: (value: boolean) => Promise<boolean>;
  onRequestOverlay: () => Promise<boolean>;
  onRequestUsage: () => Promise<boolean>;
  onRequestNotification: () => Promise<boolean>;
  onRestart: () => Promise<boolean>;
  onToggleLockScreenPrivacy: (value: boolean) => Promise<boolean>;
  onRetryPending: () => Promise<void>;
  onOpenHelp: () => void;
};

const COLOR_RULES = [
  { label: '紧急', range: '24 小时内', color: '#D94A3D' },
  { label: '较急', range: '1–3 天', color: '#EF8A2B' },
  { label: '近期', range: '3–7 天', color: '#E3B62C' },
  { label: '计划中', range: '7–30 天', color: '#2E9B79' },
  { label: '远期', range: '30 天以上', color: '#4F73D9' },
] as const;

const DEVICE_TIPS = [
  {
    brand: '华为 / 荣耀',
    path: '设置 → 应用 → 应用启动管理 → 时纪流：关闭自动管理，允许自启动、关联启动、后台活动，并把电池策略设为不限制。',
  },
  {
    brand: '小米 / Redmi',
    path: '设置 → 应用设置 → 应用管理 → 时纪流：开启自启动，省电策略设为「无限制」，并允许后台弹出界面。',
  },
  {
    brand: 'OPPO / 一加 / realme',
    path: '设置 → 应用管理 → 时纪流 → 耗电管理：允许自启动、前台服务和后台运行；最近任务中锁定时纪流。',
  },
  {
    brand: 'vivo / iQOO',
    path: '设置 → 应用与权限 → 应用管理 → 时纪流：允许自启动、关联启动和后台高耗电；电池设置中允许后台运行。',
  },
  {
    brand: '三星',
    path: '设置 → 应用 → 时纪流 → 电池：选择「不受限制」；应用权限中允许悬浮窗和通知。',
  },
  {
    brand: 'Pixel / 原生 Android',
    path: '设置 → 应用 → 时纪流：允许悬浮窗和通知；电池选择「不受限制」；若系统支持，在最近任务中锁定时纪流。',
  },
] as const;

function PermissionRow({
  label,
  level,
  hint,
  granted,
  onPress,
  last,
}: {
  label: string;
  level: AbilityLevel;
  hint: string;
  granted: boolean;
  onPress: () => void;
  last?: boolean;
}) {
  const badgeStyle = level === '必需'
    ? styles.badgeRequired
    : level === '建议' ? styles.badgeRecommended : styles.badgeOptional;
  const badgeTextStyle = level === '必需'
    ? styles.badgeTextRequired
    : level === '建议' ? styles.badgeTextRecommended : styles.badgeTextOptional;
  const buttonLabel = granted ? '已授权 · 去设置' : '去授权';

  return <View style={[styles.permissionRow, last && styles.lastRow]}>
    <View style={styles.permissionText}>
      <View style={styles.permissionTitleLine}>
        <Text style={styles.permissionLabel}>{label}</Text>
        <View style={[styles.levelBadge, badgeStyle]}>
          <Text style={[styles.levelBadgeText, badgeTextStyle]}>{level}</Text>
        </View>
      </View>
      <Text style={styles.permissionHint}>{hint}</Text>
    </View>
    <Pressable
      onPress={onPress}
      style={[styles.permissionButton, granted && styles.permissionButtonGranted]}
      accessibilityRole="button"
      accessibilityLabel={granted ? `${label}已授权，打开系统设置` : `去授权${label}`}
    >
      <Text style={[styles.permissionButtonText, granted && styles.permissionButtonTextGranted]}>{buttonLabel}</Text>
    </Pressable>
  </View>;
}

export function TaskBarSettingsScreen(props: Props) {
  const android = Platform.OS === 'android';
  const enabled = props.desktopEnabled || props.statusEnabled;
  const desktopWarning = props.desktopEnabled && !props.overlayPermission;
  const statusWarning = props.statusEnabled && !props.notificationsAllowed;
  const canRestart = android && props.available && enabled && !props.running && !desktopWarning && !statusWarning
    && (props.statusEnabled || props.overlayPermission);

  const openSystemSettings = () => {
    void Linking.openSettings().catch(() => {
      Alert.alert('无法打开系统设置', '请手动进入系统设置检查任务条权限。');
    });
  };

  const handlePermission = (granted: boolean, request: () => Promise<boolean>) => {
    if (granted) {
      openSystemSettings();
      return;
    }
    void request().catch(error => {
      Alert.alert('无法打开权限设置', error instanceof Error ? error.message : '请手动进入系统设置授权。');
    });
  };

  return <View style={styles.page}>
    <View style={styles.heroCard}>
      <MaterialDesignIcons name="view-dashboard-outline" size={27} color={accent} />
      <View style={{ flex: 1 }}>
        <Text style={styles.heroTitle}>任务条显示入口</Text>
        <Text style={styles.heroBody}>桌面悬浮条与状态栏/锁屏任务卡可以分别开启，按自己的习惯选择显示位置。</Text>
      </View>
    </View>

    {!android && <Text style={styles.warning}>iPhone 暂不支持顶部任务条，可使用桌面小组件查看今日日程和待办。</Text>}
    {android && !props.available && <Text style={styles.warning}>当前版本暂不支持顶部任务条，请更新到最新版本。</Text>}
    {android && props.available && desktopWarning && <Text style={styles.warning}>桌面悬浮条已开启，但缺少悬浮窗权限；状态栏与锁屏入口不受影响。</Text>}
    {android && props.available && statusWarning && <Text style={styles.warning}>状态栏与锁屏任务卡需要通知权限，请前往下方权限设置授权。</Text>}

    <Text style={styles.sectionTitle}>显示入口</Text>
    <View style={styles.card}>
      <View style={styles.permissionRow}>
        <View style={styles.permissionText}>
          <Text style={styles.statusLabel}>桌面悬浮条</Text>
          <Text style={styles.permissionHint}>显示在桌面和其他 App 上方，需要悬浮窗权限；关闭后不影响状态栏与锁屏。</Text>
        </View>
        <Switch
          value={props.desktopEnabled}
          disabled={!props.available || props.busy || !android}
          onValueChange={value => void props.onToggleDesktop(value)}
          trackColor={{ false: '#d9dcd6', true: '#9eaaa0' }}
          thumbColor={props.desktopEnabled ? accent : '#ffffff'}
          accessibilityLabel="桌面悬浮条开关"
        />
      </View>
      <View style={[styles.permissionRow, styles.lastRow]}>
        <View style={styles.permissionText}>
          <Text style={styles.statusLabel}>状态栏与锁屏</Text>
          <Text style={styles.permissionHint}>在通知栏和锁屏显示五色任务卡；只开这一项不需要悬浮窗权限，也不需要桌面悬浮条。</Text>
        </View>
        <Switch
          value={props.statusEnabled}
          disabled={!props.available || props.busy || !android}
          onValueChange={value => void props.onToggleStatus(value)}
          trackColor={{ false: '#d9dcd6', true: '#9eaaa0' }}
          thumbColor={props.statusEnabled ? accent : '#ffffff'}
          accessibilityLabel="状态栏与锁屏开关"
        />
      </View>
    </View>

    {props.pendingCount > 0 && <View style={[styles.card, styles.attentionCard]}>
      <Pressable
        onPress={() => void props.onRetryPending()}
        style={[styles.statusRow, styles.lastRow]}
        accessibilityRole="button"
        accessibilityLabel={`重试同步 ${props.pendingCount} 项待同步勾选`}
      >
        <Text style={styles.statusLabel}>待同步勾选</Text>
        <Text style={styles.retryValue}>{props.pendingCount} 项 · 点此重试</Text>
      </Pressable>
    </View>}
    {canRestart && <Pressable
      onPress={() => void props.onRestart()}
      disabled={props.busy}
      style={({ pressed }) => [styles.restartButton, pressed && styles.restartButtonPressed, props.busy && styles.restartButtonBusy]}
      accessibilityRole="button"
      accessibilityLabel="重新启动任务条"
    >
      <MaterialDesignIcons name="restart" size={17} color="#fff" />
      <Text style={styles.restartButtonText}>{props.busy ? '正在重启…' : '重新启动任务条'}</Text>
    </Pressable>}

    <Text style={styles.sectionTitle}>五色规则</Text>
    <View style={styles.card}>
      {COLOR_RULES.map((rule, index) => <View
        key={rule.label}
        style={[styles.colorRow, index === COLOR_RULES.length - 1 && styles.lastRow]}
      >
        <View style={[styles.colorDot, { backgroundColor: rule.color }]} />
        <Text style={styles.colorLabel}>{rule.label}</Text>
        <Text style={styles.colorRange}>{rule.range}</Text>
      </View>)}
    </View>
    <Text style={styles.caption}>色段长度按各组事项数量比例分配并保留最小可见宽度；日程到点自动移出，逾期待办归入「紧急」并标注「已逾期」。</Text>

    <Text style={styles.sectionTitle}>权限设置</Text>
    <View style={styles.card}>
      <PermissionRow
        label="悬浮窗"
        level={props.desktopEnabled ? '必需' : '可选'}
        hint="仅「桌面悬浮条」需要；只开状态栏与锁屏时不需要悬浮窗权限。"
        granted={props.overlayPermission}
        onPress={() => handlePermission(props.overlayPermission, props.onRequestOverlay)}
      />
      <PermissionRow
        label="通知权限"
        level={props.statusEnabled ? '必需' : '建议'}
        hint="状态栏/锁屏任务卡需要通知权限；仅桌面模式时只用于系统要求的前台服务常驻通知。"
        granted={props.notificationsAllowed}
        onPress={() => handlePermission(props.notificationsAllowed, props.onRequestNotification)}
      />
      <PermissionRow
        label="使用情况访问"
        level="可选"
        hint="仅用于桌面悬浮条判断当前在桌面还是其他 App，决定完整胶囊或细条；不授权也能用。"
        granted={props.usageAccess}
        onPress={() => handlePermission(props.usageAccess, props.onRequestUsage)}
        last
      />
    </View>

    <Text style={styles.sectionTitle}>锁屏与隐私</Text>
    <View style={styles.card}>
      <View style={[styles.statusRow, styles.lastRow]}>
        <View style={styles.settingText}>
          <Text style={styles.statusLabel}>锁屏隐藏任务标题</Text>
          <Text style={styles.permissionHint}>{props.statusEnabled ? '开启后锁屏只显示任务数量；解锁后的通知栏仍显示完整标题。' : '仅在开启「状态栏与锁屏」后生效。'}</Text>
        </View>
        <Switch
          value={props.lockScreenHideTitles}
          disabled={!props.available || !android || !props.statusEnabled}
          onValueChange={value => void props.onToggleLockScreenPrivacy(value)}
          trackColor={{ false: '#d9dcd6', true: '#9eaaa0' }}
          thumbColor={props.lockScreenHideTitles ? accent : '#ffffff'}
        />
      </View>
    </View>

    <Text style={styles.sectionTitle}>怎么用</Text>
    <View style={styles.card}>
      <Text style={styles.helpLine}>• 两个显示入口互相独立：可只开桌面悬浮条、只开状态栏/锁屏，或两个都开。关闭全部入口才会停止服务并清理本地快照。</Text>
      <Text style={styles.helpLine}>• 桌面显示完整胶囊：点颜色段筛选分组，再点当前同色或顶部任务条收起；点文字行打开对应日程或待办，卡片内可点“查看更多”。</Text>
      <Text style={styles.helpLine}>• 使用其他 App 时自动缩成顶部细条；需要“使用情况访问”，未授权时保持完整胶囊。</Text>
      <Text style={styles.helpLine}>• 进入时纪流时桌面悬浮条自动隐藏，回到桌面后恢复；状态栏/锁屏任务卡不受影响。</Text>
      <Text style={styles.helpLine}>• 待办点右侧圆圈后会先记为“待同步”，可在任务条或通知栏点“撤销”；回到时纪流后自动提交。组织事项会显示所属组织名。</Text>
      <Text style={styles.helpLine}>• 左滑或上滑两次只关闭桌面悬浮条；若状态栏/锁屏仍开启，会继续保留。删除通知卡片只关闭状态栏/锁屏入口。</Text>
      <Text style={[styles.helpLine, styles.lastRow]}>• 划掉后台后仅尽量保活，系统仍可能清理；重新打开时纪流后会自动恢复。</Text>
    </View>

    <Text style={styles.sectionTitle}>各机型设置</Text>
    <View style={styles.card}>
      {DEVICE_TIPS.map((tip, index) => <View
        key={tip.brand}
        style={[styles.deviceRow, index === DEVICE_TIPS.length - 1 && styles.lastRow]}
      >
        <Text style={styles.deviceBrand}>{tip.brand}</Text>
        <Text style={styles.devicePath}>{tip.path}</Text>
      </View>)}
    </View>
    <Pressable
      onPress={openSystemSettings}
      style={({ pressed }) => [styles.settingsButton, pressed && styles.settingsButtonPressed]}
      accessibilityRole="button"
      accessibilityLabel="打开系统设置"
    >
      <MaterialDesignIcons name="cog-outline" size={17} color={ink} />
      <Text style={styles.settingsButtonText}>打开系统设置</Text>
    </Pressable>

    <Text style={styles.sectionTitle}>隐私说明</Text>
    <View style={styles.card}>
      <Text style={styles.helpLine}>任务条摘要只保存在本机，用于桌面、通知栏和锁屏展示。</Text>
      <Text style={styles.helpLine}>使用情况访问只识别前台应用包名，不读取内容；只有两个入口都关闭才会停止服务并清理本地快照。</Text>
      <Text style={[styles.helpLine, styles.lastRow]}>锁屏隐藏标题只影响状态栏/锁屏入口；勾选待办后的本地待同步队列会在关闭全部入口或退出账号时清空。</Text>
    </View>

    <Text style={styles.sectionTitle}>帮助与反馈</Text>
    <View style={styles.card}>
      <Pressable
        onPress={props.onOpenHelp}
        style={styles.linkRow}
        accessibilityRole="button"
        accessibilityLabel="任务条困惑"
      >
        <Text style={styles.linkLabel}>任务条困惑</Text>
        <MaterialDesignIcons name="chevron-right" size={20} color={muted} />
      </Pressable>
    </View>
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
  attentionCard: { marginTop: 12 },
  statusRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, gap: 16 },
  lastRow: { borderBottomWidth: 0 },
  statusLabel: { color: ink, fontSize: 13 },
  retryValue: { color: accent, fontSize: 12, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  settingText: { flex: 1 },
  restartButton: { height: 44, marginTop: 10, borderRadius: 14, backgroundColor: accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  restartButtonPressed: { opacity: 0.82 },
  restartButtonBusy: { opacity: 0.55 },
  restartButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  colorRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, gap: 10 },
  colorDot: { width: 10, height: 10, borderRadius: 5 },
  colorLabel: { color: ink, fontSize: 13, fontWeight: '600', flex: 1 },
  colorRange: { color: muted, fontSize: 12 },
  caption: { color: '#989d97', fontSize: 10.5, lineHeight: 17, marginTop: 7, paddingHorizontal: 2 },
  permissionRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, paddingVertical: 9 },
  permissionText: { flex: 1 },
  permissionTitleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  permissionLabel: { color: ink, fontSize: 13, fontWeight: '600' },
  levelBadge: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeRequired: { backgroundColor: accent },
  badgeRecommended: { backgroundColor: '#fff1df' },
  badgeOptional: { backgroundColor: '#edf1f5' },
  levelBadgeText: { fontSize: 9.5, fontWeight: '700' },
  badgeTextRequired: { color: '#fff' },
  badgeTextRecommended: { color: '#96551a' },
  badgeTextOptional: { color: '#55606b' },
  permissionHint: { color: muted, fontSize: 10.5, lineHeight: 16, marginTop: 4 },
  permissionButton: { minWidth: 64, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  permissionButtonGranted: { backgroundColor: '#eef2ed' },
  permissionButtonText: { color: '#fff', fontSize: 10.5, fontWeight: '700' },
  permissionButtonTextGranted: { color: success },
  helpLine: { color: '#5f665f', fontSize: 12, lineHeight: 20, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  deviceRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line },
  deviceBrand: { color: ink, fontSize: 12, fontWeight: '600', marginBottom: 3 },
  devicePath: { color: '#5f665f', fontSize: 11.5, lineHeight: 18 },
  settingsButton: { height: 44, marginTop: 10, borderRadius: 14, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  settingsButtonPressed: { opacity: 0.72 },
  settingsButtonText: { color: ink, fontSize: 13, fontWeight: '600' },
  linkRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  linkLabel: { color: ink, fontSize: 13, fontWeight: '600' },
});
