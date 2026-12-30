import * as themeTokens from '../../shared/styles/theme';
import { surface } from '../../shared/styles/theme';
import React from 'react';
import { Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import { accent, ink, line, muted, success, urgencyColors } from '../../shared/styles/theme';
import { URGENCY_BANDS } from '../../shared/domain/urgency';

type Props = {
  available: boolean;
  desktopEnabled: boolean;
  statusEnabled: boolean;
  busy: boolean;
  running: boolean;
  overlayPermission: boolean;
  usageAccess: boolean;
  notificationsAllowed: boolean;
  batteryOptimizationIgnored: boolean;
  backgroundSettingsConfirmed: boolean;
  lockScreenHideTitles: boolean;
  pendingCount: number;
  onToggleDesktop: (value: boolean) => Promise<boolean>;
  onToggleStatus: (value: boolean) => Promise<boolean>;
  onRequestOverlay: () => Promise<boolean>;
  onRequestUsage: () => Promise<boolean>;
  onRequestNotification: () => Promise<boolean>;
  onRequestBatteryOptimization: () => Promise<boolean>;
  onOpenBackgroundSettings: () => Promise<boolean>;
  onRestart: () => Promise<boolean>;
  onToggleLockScreenPrivacy: (value: boolean) => Promise<boolean>;
  onRetryPending: () => Promise<void>;
};

function PermissionRow({ label, granted, onPress, last, grantedLabel = '已授权', actionLabel = '去授权', accessibilityLabel }: {
  label: string;
  granted: boolean;
  onPress: () => void;
  last?: boolean;
  grantedLabel?: string;
  actionLabel?: string;
  accessibilityLabel?: string;
}) {
  return <View style={[styles.permissionRow, styles.compactPermissionRow, last && styles.lastRow]}>
    <Text style={styles.permissionLabel}>{label}</Text>
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.permissionButton,
        granted && styles.permissionButtonGranted,
        pressed && styles.permissionButtonPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (granted ? `${label}${grantedLabel}，打开系统设置` : `${actionLabel}${label}`)}
    >
      <Text style={[styles.permissionButtonText, granted && styles.permissionButtonTextGranted]}>{granted ? grantedLabel : actionLabel}</Text>
    </Pressable>
  </View>;
}

export function TaskBarSettingsScreen(props: Props) {
  const Alert = useAppDialog();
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

  const handleBatteryOptimization = () => {
    void props.onRequestBatteryOptimization().catch(error => {
      Alert.alert('无法打开电池优化设置', error instanceof Error ? error.message : '请手动进入系统设置。');
    });
  };

  const handleBackgroundSettings = () => {
    void props.onOpenBackgroundSettings().catch(error => {
      Alert.alert('无法打开后台设置', error instanceof Error ? error.message : '请手动进入系统设置。');
    });
  };

  return <View style={styles.page}>
    {!android && <Text style={styles.warning}>iPhone 暂不支持任务条，可使用桌面小组件。</Text>}
    {android && !props.available && <Text style={styles.warning}>当前版本暂不支持任务条，请更新应用。</Text>}
    {android && props.available && desktopWarning && <Text style={styles.warning}>桌面悬浮条缺少悬浮窗权限，暂时无法显示。</Text>}
    {android && props.available && statusWarning && <Text style={styles.warning}>状态栏与锁屏缺少通知权限，暂时无法显示任务卡。</Text>}
    {android && props.available && enabled && !props.batteryOptimizationIgnored && <Text style={styles.warning}>电池优化可能清理任务条，建议设为不限制。</Text>}

    <Text style={styles.sectionTitle}>显示入口</Text>
    <View style={styles.card}>
      <View style={styles.permissionRow}>
        <View style={styles.permissionText}>
          <Text style={styles.statusLabel}>桌面悬浮条</Text>
          <Text style={styles.permissionHint}>显示在桌面和其他应用上方</Text>
        </View>
        <Switch
          value={props.desktopEnabled}
          disabled={!props.available || props.busy || !android}
          onValueChange={value => void props.onToggleDesktop(value)}
          trackColor={{ false: themeTokens.borderSoftGreen, true: themeTokens.textMutedGreen }}
          thumbColor={props.desktopEnabled ? accent : surface}
          accessibilityLabel="桌面悬浮条开关"
        />
      </View>
      <View style={[styles.permissionRow, styles.lastRow]}>
        <View style={styles.permissionText}>
          <Text style={styles.statusLabel}>状态栏与锁屏</Text>
          <Text style={styles.permissionHint}>在通知栏和锁屏显示任务卡</Text>
        </View>
        <Switch
          value={props.statusEnabled}
          disabled={!props.available || props.busy || !android}
          onValueChange={value => void props.onToggleStatus(value)}
          trackColor={{ false: themeTokens.borderSoftGreen, true: themeTokens.textMutedGreen }}
          thumbColor={props.statusEnabled ? accent : surface}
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
      <MaterialDesignIcons name="restart" size={17} color={themeTokens.surface} />
      <Text style={styles.restartButtonText}>{props.busy ? '正在重启…' : '重新启动任务条'}</Text>
    </Pressable>}

    <Text style={styles.sectionTitle}>五色规则</Text>
    <View style={styles.card}>
      {URGENCY_BANDS.map((band, index) => <View
        key={band.id}
        style={[styles.colorRow, index === URGENCY_BANDS.length - 1 && styles.lastRow]}
      >
        <View style={[styles.colorDot, { backgroundColor: urgencyColors[band.id] }]} />
        <Text style={styles.colorLabel}>{band.label}</Text>
        <Text style={styles.colorRange}>{band.hint}</Text>
      </View>)}
    </View>

    {android && props.available && <>
      <Text style={styles.sectionTitle}>权限设置</Text>
      <View style={styles.card}>
        <PermissionRow
          label="悬浮窗"
          granted={props.overlayPermission}
          onPress={() => handlePermission(props.overlayPermission, props.onRequestOverlay)}
        />
        <PermissionRow
          label="通知权限"
          granted={props.notificationsAllowed}
          onPress={() => handlePermission(props.notificationsAllowed, props.onRequestNotification)}
        />
        <PermissionRow
          label="使用情况访问"
          granted={props.usageAccess}
          onPress={() => handlePermission(props.usageAccess, props.onRequestUsage)}
          last
        />
      </View>

      <Text style={styles.sectionTitle}>后台保活</Text>
      <View style={styles.card}>
        <PermissionRow
          label="电池优化"
          granted={props.batteryOptimizationIgnored}
          grantedLabel="已成功"
          actionLabel="去设置"
          onPress={handleBatteryOptimization}
          accessibilityLabel={props.batteryOptimizationIgnored ? '电池优化已成功，打开系统设置' : '去设置电池优化'}
        />
        <PermissionRow
          label="本机后台设置"
          granted={props.backgroundSettingsConfirmed}
          grantedLabel="已成功"
          actionLabel="去设置"
          onPress={handleBackgroundSettings}
          accessibilityLabel={props.backgroundSettingsConfirmed ? '本机后台设置已成功，打开系统设置' : '去设置本机后台设置'}
          last
        />
      </View>
    </>}

    <Text style={styles.sectionTitle}>锁屏与隐私</Text>
    <View style={styles.card}>
      <View style={[styles.statusRow, styles.lastRow]}>
        <View style={styles.settingText}>
          <Text style={styles.statusLabel}>锁屏隐藏任务标题</Text>
        </View>
        <Switch
          value={props.lockScreenHideTitles}
          disabled={!props.available || !android || !props.statusEnabled}
          onValueChange={value => void props.onToggleLockScreenPrivacy(value)}
          trackColor={{ false: themeTokens.borderSoftGreen, true: themeTokens.textMutedGreen }}
          thumbColor={props.lockScreenHideTitles ? accent : surface}
        />
      </View>
    </View>

  </View>;
}

const styles = StyleSheet.create({
  page: { paddingBottom: 28 },
  warning: { color: themeTokens.warningText, backgroundColor: themeTokens.warningSoft, borderRadius: 12, padding: 12, fontSize: 12, lineHeight: 18, marginTop: 12 },
  sectionTitle: { color: ink, fontSize: 13, fontWeight: '700', marginTop: 22, marginBottom: 9 },
  card: { backgroundColor: surface, borderRadius: 20, borderWidth: 1, borderColor: line, paddingHorizontal: 15 },
  attentionCard: { marginTop: 12 },
  statusRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, gap: 16 },
  lastRow: { borderBottomWidth: 0 },
  statusLabel: { color: ink, fontSize: 13 },
  retryValue: { color: accent, fontSize: 12, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  settingText: { flex: 1 },
  restartButton: { height: 44, marginTop: 10, borderRadius: 14, backgroundColor: accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  restartButtonPressed: { opacity: 0.82 },
  restartButtonBusy: { opacity: 0.55 },
  restartButtonText: { color: surface, fontSize: 13, fontWeight: '700' },
  colorRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, gap: 10 },
  colorDot: { width: 10, height: 10, borderRadius: 5 },
  colorLabel: { color: ink, fontSize: 13, fontWeight: '600', flex: 1 },
  colorRange: { color: muted, fontSize: 12 },
  permissionRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: line, paddingVertical: 9 },
  permissionText: { flex: 1 },
  compactPermissionRow: { minHeight: 52, paddingVertical: 6, justifyContent: 'space-between' },
  permissionLabel: { color: ink, fontSize: 13, fontWeight: '600', flex: 1 },
  permissionHint: { color: muted, fontSize: 10.5, lineHeight: 16, marginTop: 4 },
  permissionButton: { minWidth: 64, height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  permissionButtonGranted: { backgroundColor: themeTokens.surfaceGreenTint5 },
  permissionButtonPressed: { opacity: 0.72 },
  permissionButtonText: { color: surface, fontSize: 10.5, fontWeight: '700' },
  permissionButtonTextGranted: { color: success },
});
