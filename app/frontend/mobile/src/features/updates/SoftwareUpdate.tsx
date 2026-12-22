import * as themeTokens from '../../shared/styles/theme';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import type { UpdateInfo, UpdateStatus } from './softwareUpdateModule';

// 只负责展示与按钮分发；下载、暂停、续传、安装跳转由 useAppUpdateController 承担。
// 安装可用性必须使用与版本绑定的状态（见 updateBinding.ts），不要仅凭 status === 'complete' 判断。
type Props = {
  visible: boolean;
  info: UpdateInfo | null;
  status: UpdateStatus;
  plannedBytes: number;
  onClose: () => void;
  onStart: () => void;
  onPause: () => void;
  onInstall: () => void;
};

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 MB';
  const megabytes = value / (1024 * 1024);
  return `${megabytes >= 100 ? Math.round(megabytes) : megabytes.toFixed(1)} MB`;
}

export function SoftwareUpdate({ visible, info, status, plannedBytes, onClose, onStart, onPause, onInstall }: Props) {
  if (!info) return null;
  const isIdle = status.state === 'idle';
  const isDownloading = status.state === 'downloading';
  const isPaused = status.state === 'paused';
  const isFailed = status.state === 'failed';
  const isComplete = status.state === 'complete';
  // The selected delta determines the expected download size before the native
  // downloader has reported its first status update. During transfer the native
  // transferTotal is authoritative because a failed delta falls back to full.
  const startingTotal = plannedBytes > 0 ? plannedBytes : info.size_bytes;
  const transferTotal = isIdle ? startingTotal : (status.transferTotal || status.total || startingTotal);
  const usingDelta = transferTotal < info.size_bytes;
  const percent = transferTotal > 0 ? Math.min(100, Math.round((status.downloaded / transferTotal) * 100)) : 0;
  const progressText = isComplete
    ? '更新已准备好'
    : isIdle
      ? `预计下载 ${formatBytes(transferTotal)}${usingDelta ? '（差量更新）' : ''}`
      : `${formatBytes(status.downloaded)} / ${formatBytes(transferTotal)}`;

  const primaryAction = isComplete ? onInstall : isDownloading ? onPause : onStart;
  const primaryLabel = isComplete ? '立即安装' : isDownloading ? '暂停下载' : isPaused ? '继续下载' : isFailed ? '重新下载' : '下载更新';

  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.promptBackdrop}><View style={styles.promptCard} accessibilityViewIsModal>
      <View style={styles.promptEyebrow}><Text style={styles.promptEyebrowText}>软件更新</Text></View>
      <Text style={styles.promptTitle}>发现新版本 {info.version}</Text>
      {!!info.notes?.trim() && <Text style={styles.promptBody}>{info.notes.trim()}</Text>}
      <Text style={styles.promptBody}>{progressText}{isComplete || isIdle ? '' : `（${percent}%）`}</Text>
      {(isDownloading || isPaused || isComplete) && <View
        style={local.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: isComplete ? 100 : percent }}
        accessibilityLabel="下载进度"
      ><View style={[local.fill, { width: `${isComplete ? 100 : percent}%` }]} /></View>}
      {isFailed && !!status.error && <Text style={styles.promptBody}>{status.error}</Text>}
      <View style={styles.promptActions}>
        <Pressable onPress={onClose} style={styles.promptSecondary} accessibilityRole="button" accessibilityLabel={isDownloading ? '后台下载' : '稍后再说'}><Text style={styles.promptSecondaryText}>{isDownloading ? '后台下载' : '稍后'}</Text></Pressable>
        <Pressable onPress={primaryAction} style={styles.promptPrimary} accessibilityRole="button" accessibilityLabel={primaryLabel}><Text style={styles.promptPrimaryText}>{primaryLabel}</Text></Pressable>
      </View>
    </View></View>
  </Modal>;
}

const local = StyleSheet.create({
  track: { height: 6, marginTop: 10, borderRadius: 4, overflow: 'hidden', backgroundColor: themeTokens.surfaceGreenTint2 },
  fill: { height: 6, borderRadius: 4, backgroundColor: themeTokens.ink },
});
