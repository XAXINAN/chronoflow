import React from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import type { AppAnnouncement } from './announcementService';

export function AnnouncementModal({ announcement, onDismiss }: { announcement: AppAnnouncement; onDismiss: () => void }) {
  const close = () => { if (announcement.dismissible) onDismiss(); };
  const open = () => { if (announcement.action_url && announcement.action_url.startsWith('https://chronocloud.top/')) void Linking.openURL(announcement.action_url); };
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={styles.promptBackdrop}><View style={styles.promptCard} accessibilityViewIsModal>
      <View style={[styles.promptEyebrow, announcement.level === 'critical' && styles.dangerEyebrow]}>
        <Text style={[styles.promptEyebrowText, announcement.level === 'critical' && styles.dangerText]}>
          {announcement.level === 'critical' ? '重要公告' : announcement.level === 'warning' ? '注意' : '公告'}
        </Text>
      </View>
      <Text style={styles.promptTitle}>{announcement.title}</Text>
      <Text style={styles.promptBody}>{announcement.body}</Text>
      <View style={styles.promptActions}>
        {announcement.dismissible && <Pressable onPress={close} style={styles.promptSecondary} accessibilityRole="button"><Text style={styles.promptSecondaryText}>稍后</Text></Pressable>}
        {announcement.action_url && <Pressable onPress={open} style={styles.promptPrimary} accessibilityRole="button"><Text style={styles.promptPrimaryText}>{announcement.action_label || '查看详情'}</Text></Pressable>}
      </View>
    </View></View>
  </Modal>;
}
