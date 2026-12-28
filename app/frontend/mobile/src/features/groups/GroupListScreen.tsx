import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { GroupInvitation, GroupJoinResult, GroupSummary } from '../../shared/models/api';
import { iconMuted, inkStrong } from '../../shared/styles/theme';
import { groupRoleLabel } from './groupFormat';
import { GroupAvatar } from './GroupPageHeader';
import { groupStyles as gs } from './groupStyles';

type Props = {
  groups: GroupSummary[];
  invitations: GroupInvitation[];
  unreadNotifications: number;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenGroup: (groupId: number) => void;
  onAddGroup: () => void;
  onOpenNotifications: () => void;
  onAcceptInvitation: (invitationId: number) => Promise<GroupJoinResult>;
  onDeclineInvitation: (invitationId: number) => Promise<unknown>;
};

export function GroupListScreen({ groups, invitations, unreadNotifications, refreshing, onRefresh,
  onOpenGroup, onAddGroup, onOpenNotifications, onAcceptInvitation, onDeclineInvitation }: Props) {
  const Alert = useAppDialog();
  const [busyInvitationId, setBusyInvitationId] = useState<number | null>(null);
  const pendingInvitations = invitations.filter(item => item.status === 'pending');

  async function acceptInvitation(item: GroupInvitation) {
    if (busyInvitationId != null) return;
    setBusyInvitationId(item.id);
    try {
      const result = await onAcceptInvitation(item.id);
      if (result.status === 'joined') onOpenGroup(result.group_id);
      else Alert.alert('申请已提交', `你曾被移出「${item.group_name}」，重新加入需要管理员审核。`);
    } catch (error) {
      Alert.alert('加入失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setBusyInvitationId(null);
    }
  }

  async function declineInvitation(item: GroupInvitation) {
    if (busyInvitationId != null) return;
    setBusyInvitationId(item.id);
    try {
      await onDeclineInvitation(item.id);
    } catch (error) {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setBusyInvitationId(null);
    }
  }

  return <ScrollView
    contentContainerStyle={gs.scrollContent}
    alwaysBounceVertical
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={inkStrong} colors={[inkStrong]} />}
  >
    {unreadNotifications > 0 && <View style={gs.listCard}>
      <Pressable onPress={onOpenNotifications} style={gs.navRow} accessibilityRole="button" accessibilityLabel="查看群组通知">
        <View style={gs.rowGlyph}><MaterialDesignIcons name="bell-outline" size={19} color={inkStrong} /></View>
        <View style={gs.rowGrow}>
          <Text style={gs.rowTitle}>群组通知</Text>
          <Text style={gs.rowSubtitle}>{unreadNotifications} 条未读消息</Text>
        </View>
        <View style={gs.rowTail}><View style={gs.unreadDot} /><MaterialDesignIcons name="chevron-right" size={20} color={iconMuted} /></View>
      </Pressable>
    </View>}

    {pendingInvitations.length > 0 && <>
      <Text style={gs.sectionTitle}>群组邀请</Text>
      <View style={gs.listCard}>
        {pendingInvitations.map((item, index) => <View key={item.id} style={[gs.row, index < pendingInvitations.length - 1 && gs.rowDivider, { alignItems: 'flex-start' }]}>
          <GroupAvatar name={item.group_name} url={item.group_avatar_url} size={44} />
          <View style={gs.rowGrow}>
            <Text style={gs.rowTitle}>{item.group_name}</Text>
            <Text style={gs.rowSubtitle}>{item.inviter_nickname} 邀请你加入</Text>
            <View style={gs.smallButtonRow}>
              <Pressable disabled={busyInvitationId != null} onPress={() => void acceptInvitation(item)} style={gs.smallButton} accessibilityRole="button">
                <Text style={gs.smallButtonText}>接受</Text>
              </Pressable>
              <Pressable disabled={busyInvitationId != null} onPress={() => void declineInvitation(item)} style={gs.smallButton} accessibilityRole="button">
                <Text style={[gs.smallButtonText, gs.muted]}>拒绝</Text>
              </Pressable>
            </View>
          </View>
        </View>)}
      </View>
    </>}

    {groups.length === 0 ? <Pressable onPress={onAddGroup} style={[gs.emptyCard, { marginTop: unreadNotifications > 0 || pendingInvitations.length > 0 ? 12 : 0 }]} accessibilityRole="button">
      <MaterialDesignIcons name="account-group-outline" size={30} color={iconMuted} />
      <Text style={gs.emptyText}>还没有群组</Text>
      <Text style={gs.rowSubtitle}>点击右上角加号创建或加入群组</Text>
    </Pressable> : <View style={[gs.listCard, { marginTop: unreadNotifications > 0 || pendingInvitations.length > 0 ? 12 : 0 }]}>
      {groups.map((group, index) => <Pressable
        key={group.id}
        onPress={() => onOpenGroup(group.id)}
        accessibilityRole="button"
        accessibilityLabel={`打开群组：${group.name}`}
        style={({ pressed }) => [gs.navRow, index < groups.length - 1 && gs.navRowDivider, pressed && gs.cardPressed]}
      >
        <GroupAvatar name={group.name} url={group.avatar_url} size={44} />
        <View style={gs.rowGrow}>
          <Text style={gs.rowTitle} numberOfLines={1}>{group.name}</Text>
          <Text style={gs.rowSubtitle} numberOfLines={1}>{group.member_count} 位成员{group.role && group.role !== 'member' ? ` · ${groupRoleLabel(group.role)}` : ''}</Text>
        </View>
        <MaterialDesignIcons name="chevron-right" size={21} color={iconMuted} />
      </Pressable>)}
    </View>}
  </ScrollView>;
}
