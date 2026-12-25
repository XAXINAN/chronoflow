import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { styles } from '../../shared/styles/appStyles';
import * as themeTokens from '../../shared/styles/theme';
import { AnnouncementModal } from './AnnouncementModal';
import { useAnnouncements } from './useAnnouncements';
import type { AppAnnouncement } from './announcementService';
import { boundDownloadStatus } from '../updates/updateBinding';
import { pauseUpdate } from '../updates/softwareUpdateModule';
import type { useAppUpdateController } from '../updates/useAppUpdateController';

type Props = { update: ReturnType<typeof useAppUpdateController>; versionCode: number };

const LEVEL_LABEL: Record<AppAnnouncement['level'], string> = { info: '公告', warning: '注意', critical: '重要公告' };

/** 「我的 → 公告」：关闭弹窗提醒后仍可查看完整公告，软件更新公告继续提供应用内更新。 */
export function AnnouncementInboxScreen({ update, versionCode }: Props) {
  const { items, error, loaded, refresh } = useAnnouncements(true, versionCode);
  const [selected, setSelected] = useState<AppAnnouncement | null>(null);
  const selectedUpdate = selected?.kind === 'software_update' && selected.update && selected.update.version_code > versionCode ? {
    info: selected.update,
    status: boundDownloadStatus(update.downloadStatus, selected.update),
    plannedBytes: update.plannedDownloadBytes,
    onStart: () => { if (selected.update) void update.downloadAppUpdate(selected.update); },
    onPause: () => { void pauseUpdate(); },
    onInstall: () => { void update.installAppUpdate(); },
  } : undefined;

  return <>
    {!loaded && !error ? <View style={{ paddingVertical: 30, alignItems: 'center' }}>
      <ActivityIndicator color={themeTokens.accent} />
      <Text style={[styles.profileHint, { marginTop: 10 }]}>正在加载公告…</Text>
    </View> : error ? <View style={styles.profileCard}>
      <Text style={styles.profileHint}>{error}</Text>
      <Pressable style={styles.profileAction} onPress={() => { void refresh(); }} accessibilityRole="button" accessibilityLabel="重新加载公告">
        <Text style={styles.profileActionText}>重新加载</Text>
      </Pressable>
    </View> : items.length === 0 ? <Text style={styles.profileHint}>暂无公告</Text> : items.map(item => {
      const isUpdate = item.kind === 'software_update';
      const info = isUpdate ? item.update : undefined;
      const updateAvailable = !!info && info.version_code > versionCode;
      const hint = isUpdate && !updateAvailable
        ? (info ? '当前已是最新版本，无需更新。' : '暂时无法确认可更新版本，请稍后刷新。')
        : '';
      return <View key={item.id} style={[styles.profileCard, styles.announcementCard, { marginBottom: 12 }]}>
        <View style={[styles.promptEyebrow, item.level === 'critical' && styles.dangerEyebrow]}>
          <Text style={[styles.promptEyebrowText, item.level === 'critical' && styles.dangerText]}>{isUpdate ? '软件更新' : LEVEL_LABEL[item.level]}</Text>
        </View>
        <Text style={styles.promptTitle}>{item.title}</Text>
        <Text style={styles.promptBody}>{item.body}</Text>
        {!!hint && <Text style={styles.profileHint}>{hint}</Text>}
        {(!isUpdate || updateAvailable) && <Pressable style={styles.profileAction} onPress={() => setSelected(item)} accessibilityRole="button" accessibilityLabel={isUpdate ? '查看并更新软件公告' : `查看公告：${item.title}`}>
          <Text style={styles.profileActionText}>{isUpdate ? '查看并更新' : '查看'}</Text>
        </Pressable>}
      </View>;
    })}
    {selected && (selected.kind === 'notice' || selectedUpdate) && <AnnouncementModal
      key={selected.id}
      announcement={{ ...selected, dismissible: true }}
      onDismiss={() => setSelected(null)}
      update={selectedUpdate}
    />}
  </>;
}
