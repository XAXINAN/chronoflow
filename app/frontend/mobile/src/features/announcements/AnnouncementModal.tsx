import * as themeTokens from '../../shared/styles/theme';
import React from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import type { AppAnnouncement } from './announcementService';
import { updateAnnouncementPresentation } from '../updates/updateAnnouncement';
import type { UpdateInfo, UpdateStatus } from '../updates/updateStatus';

export type SoftwareUpdateAnnouncementState = {
  info: UpdateInfo;
  status: UpdateStatus;
  plannedBytes: number;
  onStart: () => void;
  onPause: () => void;
  onInstall: () => void;
};

type Props = {
  announcement: AppAnnouncement;
  onDismiss: () => void;
  update?: SoftwareUpdateAnnouncementState;
};

export function AnnouncementModal({ announcement, onDismiss, update }: Props) {
  const isUpdate = announcement.kind === 'software_update';
  if (isUpdate && !update) return null;
  const close = () => { if (announcement.dismissible) onDismiss(); };
  const open = () => { if (announcement.action_url && announcement.action_url.startsWith('https://chronocloud.top/')) void Linking.openURL(announcement.action_url); };
  const levelLabel = announcement.level === 'critical' ? '重要公告' : announcement.level === 'warning' ? '注意' : '公告';
  const presentation = update ? updateAnnouncementPresentation(update.info, update.status, update.plannedBytes) : null;
  const primary = () => {
    if (!update || !presentation) return;
    if (presentation.primaryAction === 'pause') update.onPause();
    else if (presentation.primaryAction === 'install') update.onInstall();
    else update.onStart();
  };
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={styles.promptBackdrop}><View style={styles.promptCard} accessibilityViewIsModal>
      <View style={[styles.promptEyebrow, announcement.level === 'critical' && styles.dangerEyebrow]}>
        <Text style={[styles.promptEyebrowText, announcement.level === 'critical' && styles.dangerText]}>
          {isUpdate ? '软件更新' : levelLabel}
        </Text>
      </View>
      <Text style={styles.promptTitle}>{announcement.title}</Text>
      <Text style={styles.promptBody}>{announcement.body}</Text>
      {isUpdate && presentation && <>
        <Text style={styles.promptBody}>{presentation.progressText}</Text>
        {presentation.showProgress && <View
          style={local.track}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: presentation.percent }}
          accessibilityLabel="下载进度"
        ><View style={[local.fill, { width: `${presentation.percent}%` }]} /></View>}
        {!!presentation.error && <Text style={styles.promptBody}>{presentation.error}</Text>}
      </>}
      <View style={styles.promptActions}>
        {announcement.dismissible && <Pressable onPress={onDismiss} style={styles.promptSecondary} accessibilityRole="button" accessibilityLabel={isUpdate && presentation ? presentation.secondaryLabel : '稍后'}><Text style={styles.promptSecondaryText}>{isUpdate && presentation ? presentation.secondaryLabel : '稍后'}</Text></Pressable>}
        {isUpdate && presentation
          ? <Pressable onPress={primary} style={styles.promptPrimary} accessibilityRole="button" accessibilityLabel={presentation.primaryLabel}><Text style={styles.promptPrimaryText}>{presentation.primaryLabel}</Text></Pressable>
          : announcement.action_url && <Pressable onPress={open} style={styles.promptPrimary} accessibilityRole="button" accessibilityLabel={announcement.action_label || '查看详情'}><Text style={styles.promptPrimaryText}>{announcement.action_label || '查看详情'}</Text></Pressable>}
      </View>
    </View></View>
  </Modal>;
}

const local = StyleSheet.create({
  track: { height: 6, marginTop: 10, borderRadius: 4, overflow: 'hidden', backgroundColor: themeTokens.surfaceGreenTint2 },
  fill: { height: 6, borderRadius: 4, backgroundColor: themeTokens.ink },
});
