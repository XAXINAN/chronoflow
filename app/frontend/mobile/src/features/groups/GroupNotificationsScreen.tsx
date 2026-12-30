import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { GroupEventItem, GroupNotification } from '../../shared/models/api';
import { iconMuted, inkStrong } from '../../shared/styles/theme';
import { groupNotificationTarget, shortDateTime } from './groupFormat';
import { GroupPageHeader } from './GroupPageHeader';
import { groupStyles as gs } from './groupStyles';
import type { GroupFocusTarget } from './useGroupsController';

type Props = {
  notifications: GroupNotification[];
  groupEvents: GroupEventItem[];
  refreshing: boolean;
  onRefresh: () => void;
  onBack: () => void;
  onOpenGroup: (groupId: number, target?: GroupFocusTarget | null) => void;
  onMarkRead: (notificationId: number) => Promise<unknown>;
  onMarkAllRead: () => Promise<unknown>;
};

function notificationVisual(kind: string): {
  icon: React.ComponentProps<typeof MaterialDesignIcons>['name'];
  color: string;
  style: object | null;
} {
  const value = kind.toLowerCase();
  if (value.includes('join') || value.includes('request')) return { icon: 'account-clock-outline', color: '#a66b26', style: gs.messageTypeRequest };
  if (value.includes('event')) return { icon: 'calendar-outline', color: '#315b4b', style: gs.messageTypeEvent };
  if (value.includes('todo')) return { icon: 'format-list-checks', color: '#9a5b20', style: gs.messageTypeTodo };
  if (value.includes('feedback') || value.includes('return')) return { icon: 'bell-outline', color: '#c93b32', style: gs.messageTypeFeedback };
  return { icon: 'message-outline', color: '#606660', style: null };
}

export function GroupNotificationsScreen({ notifications, groupEvents, refreshing, onRefresh, onBack,
  onOpenGroup, onMarkRead, onMarkAllRead }: Props) {
  const Alert = useAppDialog();
  const [busy, setBusy] = useState(false);
  const unreadCount = notifications.filter(item => !item.read_at).length;

  async function openNotification(item: GroupNotification) {
    if (busy) return;
    setBusy(true);
    try {
      if (!item.read_at) await onMarkRead(item.id);
      if (item.group_id != null) onOpenGroup(item.group_id, groupNotificationTarget(item, groupEvents));
    } catch (error) {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setBusy(false);
    }
  }

  async function markAllRead() {
    if (busy || unreadCount === 0) return;
    setBusy(true);
    try { await onMarkAllRead(); }
    catch (error) { Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { setBusy(false); }
  }

  return <View style={{ flex: 1 }}>
    <GroupPageHeader title="群组通知" onBack={onBack} rightLabel={unreadCount > 0 ? '全部已读' : undefined} onRightPress={unreadCount > 0 ? markAllRead : undefined} rightDisabled={busy || unreadCount === 0} />
    <ScrollView
      contentContainerStyle={gs.scrollContent}
      alwaysBounceVertical
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={inkStrong} colors={[inkStrong]} />}
    >
      {notifications.length === 0 ? <View style={gs.emptyCard}>
        <MaterialDesignIcons name="bell-outline" size={30} color={iconMuted} />
        <Text style={gs.emptyText}>暂无群组通知</Text>
      </View> : notifications.map(item => {
        const visual = notificationVisual(item.kind);
        const unread = !item.read_at;
        return <Pressable
          key={item.id}
          disabled={busy}
          onPress={() => void openNotification(item)}
          style={({ pressed }) => [gs.messageItem, pressed && gs.cardPressed]}
          accessibilityRole="button"
        >
          <View style={[gs.messageTypeIcon, visual.style]}>
            <MaterialDesignIcons name={visual.icon} size={18} color={visual.color} />
          </View>
          <View style={gs.messageBody}>
            <View style={gs.messageTop}>
              <Text style={[gs.messageTitle, unread && gs.messageTitleUnread]} numberOfLines={1}>{item.title}</Text>
              {unread && <View style={gs.unreadDot} />}
              <Text style={gs.messageTime}>{shortDateTime(item.created_at)}</Text>
            </View>
            <Text style={gs.messagePreview} numberOfLines={2}>{item.body}</Text>
          </View>
          {item.group_id != null && <MaterialDesignIcons name="chevron-right" size={18} color={iconMuted} style={gs.messageArrow} />}
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}
