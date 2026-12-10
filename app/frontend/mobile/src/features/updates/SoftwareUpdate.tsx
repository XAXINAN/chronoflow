import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import type { UpdateInfo, UpdateStatus } from './softwareUpdate';

// 注意：本文件为重建版本。原文件在一次误操作中被删除，且工作区没有版本控制记录。
// 重建依据是固定下来的调用契约：
//   - AppContent.tsx 中的调用签名（visible / info / status / onClose / onStart / onPause / onInstall）
//   - useAppUpdateController.ts 中的状态流转与提示文案
//   - softwareUpdate.ts 中的 UpdateInfo / UpdateStatus 字段
// 行为（下载、暂停、续传、安装跳转）全部由 controller 承担，这里只做展示与按钮分发。
type Props = {
  visible: boolean;
  info: UpdateInfo | null;
  status: UpdateStatus;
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

export function SoftwareUpdate({ visible, info, status, onClose, onStart, onPause, onInstall }: Props) {
  if (!info) return null;
  const isDownloading = status.state === 'downloading';
  const isPaused = status.state === 'paused';
  const isFailed = status.state === 'failed';
  const isComplete = status.state === 'complete';
  const percent = status.total > 0 ? Math.min(100, Math.round((status.downloaded / status.total) * 100)) : 0;
  const progressText = isComplete
    ? `已下载 ${formatBytes(info.size_bytes)}`
    : `${formatBytes(status.downloaded)} / ${formatBytes(status.total || info.size_bytes)}`;

  const primaryAction = isComplete ? onInstall : isDownloading ? onPause : onStart;
  const primaryLabel = isComplete ? '立即安装' : isDownloading ? '暂停下载' : isPaused ? '继续下载' : isFailed ? '重新下载' : '下载更新';

  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.promptBackdrop}><View style={styles.promptCard} accessibilityViewIsModal>
      <View style={styles.promptEyebrow}><Text style={styles.promptEyebrowText}>软件更新</Text></View>
      <Text style={styles.promptTitle}>发现新版本 {info.version}</Text>
      {!!info.notes?.trim() && <Text style={styles.promptBody}>{info.notes.trim()}</Text>}
      <Text style={styles.promptBody}>{progressText}{isComplete ? '' : `（${percent}%）`}</Text>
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
  track: { height: 6, marginTop: 10, borderRadius: 4, overflow: 'hidden', backgroundColor: '#eff1ed' },
  fill: { height: 6, borderRadius: 4, backgroundColor: '#222222' },
});
