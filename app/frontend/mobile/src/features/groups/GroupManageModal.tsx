import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clipboard, Pressable, ScrollView, Share, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import { PageTransition } from '../../shared/components/PageTransition';
import type {
  GroupAnnouncement,
  GroupJoinMode,
  GroupJoinRequest,
  GroupMember,
  GroupSummary,
} from '../../shared/models/api';
import { iconMuted, inkStrong, textPlaceholder, textSecondaryDeep } from '../../shared/styles/theme';
import { chooseAndUploadGroupAvatar } from './groupService';
import { groupJoinModeLabel, groupMemberNumberLabel, groupRoleLabel, shortDateTime } from './groupFormat';
import { GroupAvatar } from './GroupPageHeader';
import { GroupQrCode } from './GroupQrCode';
import { GroupModalSafeArea } from './GroupModalSafeArea';
import { GroupScreenModal } from './GroupScreenModal';
import type { GroupScreenModalHandle } from './GroupScreenModal';
import { ensureGroupPushRegistered } from './groupPushService';
import { groupStyles as gs } from './groupStyles';
import type { GroupsController } from './useGroupsController';

type Props = {
  token: string | null;
  currentUserId: number | null;
  controller: GroupsController;
  group: GroupSummary;
  members: GroupMember[];
  announcements: GroupAnnouncement[];
  joinRequests: GroupJoinRequest[];
  initialSection?: Section;
  onClose: () => void;
  onLeftOrDissolved: () => void;
};

type Section = 'root' | 'info' | 'announcements' | 'invite' | 'join' | 'members' | 'settings';

function ManageRow({ icon, label, onPress, badge, danger, disabled, divider }: {
  icon: React.ComponentProps<typeof MaterialDesignIcons>['name'];
  label: string;
  onPress: () => void;
  badge?: number;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
}) {
  return <Pressable
    disabled={disabled}
    onPress={onPress}
    style={[gs.manageRow, divider && gs.manageRowDivider, disabled && gs.actionButtonDisabled]}
    accessibilityRole="button"
    accessibilityLabel={label}
  >
    <View style={[gs.manageIcon, danger && gs.manageDangerIcon]}>
      <MaterialDesignIcons name={icon} size={17} color={danger ? '#c93b32' : '#5b625c'} />
    </View>
    <Text style={[gs.manageLabel, danger && gs.manageDangerLabel]}>{label}</Text>
    {!!badge && <View style={gs.manageBadge}><Text style={gs.manageBadgeText}>{badge > 99 ? '99+' : badge}</Text></View>}
    <MaterialDesignIcons name="chevron-right" size={18} color={iconMuted} />
  </Pressable>;
}

const SECTION_TITLES: Record<Section, string> = {
  root: '群组管理',
  info: '群信息',
  announcements: '群公告',
  invite: '邀请成员',
  join: '入群申请',
  members: '成员管理',
  settings: '消息通知',
};

export function GroupManageModal({ token, currentUserId, controller, group, members, announcements, joinRequests, initialSection = 'root', onClose, onLeftOrDissolved }: Props) {
  const Alert = useAppDialog();
  const { width } = useWindowDimensions();
  const [section, setSection] = useState<Section>(initialSection);
  const [sectionDirection, setSectionDirection] = useState<'forward' | 'back'>('forward');
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || '');
  const [joinMode, setJoinMode] = useState<GroupJoinMode>(group.join_mode);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<number | null>(null);
  const [inviteNumber, setInviteNumber] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviteError, setInviteError] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modalRef = useRef<GroupScreenModalHandle>(null);
  const canManage = group.role === 'owner' || group.role === 'admin';
  const isOwner = group.role === 'owner';
  const activeMembers = useMemo(() => members.filter(member => member.status === 'active'), [members]);
  const activeAdmins = activeMembers.filter(member => member.role === 'admin').length;

  useEffect(() => {
    setName(group.name);
    setDescription(group.description || '');
    setJoinMode(group.join_mode);
  }, [group.id, group.name, group.description, group.join_mode, group.avatar_url]);

  useEffect(() => {
    if (!canManage && (section === 'invite' || section === 'join' || section === 'members')) {
      setSectionDirection('back');
      setSection('root');
    }
  }, [canManage, section]);

  useEffect(() => {
    if (section !== 'settings' || !token || !group.push_enabled) return;
    // 已经允许通知的旧用户进入群设置时补一次静默设备注册；不会主动弹权限窗。
    void ensureGroupPushRegistered(token).catch(() => undefined);
  }, [group.id, group.push_enabled, section, token]);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  async function saveInfo() {
    if (!name.trim() || busy) return;
    setBusy('info');
    try {
      await controller.updateGroupInfo(group.id, {
        name: name.trim(),
        description: description.trim() || null,
        join_mode: joinMode,
      });
      Alert.alert('已保存');
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(null); }
  }

  function chooseJoinMode() {
    Alert.alert('加入方式', undefined, [
      { text: '直接加入', secondary: true, onPress: () => setJoinMode('direct') },
      { text: '管理员审核', secondary: true, onPress: () => setJoinMode('approval') },
      { text: '取消', style: 'cancel' },
    ]);
  }

  async function changeAvatar() {
    if (!token || avatarBusy) return;
    setAvatarBusy(true);
    try {
      const uploaded = await chooseAndUploadGroupAvatar(token);
      if (uploaded) await controller.changeGroupAvatar(group.id, uploaded.id);
    } catch (error) {
      Alert.alert('头像上传失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setAvatarBusy(false); }
  }

  function openSection(next: Section) {
    if (next === section) return;
    setSectionDirection('forward');
    setSection(next);
  }

  async function saveAnnouncement() {
    if (!announcementDraft.trim() || busy) return;
    setBusy('announcement');
    try {
      if (editingAnnouncementId != null) await controller.editAnnouncement(group.id, editingAnnouncementId, announcementDraft.trim());
      else await controller.addAnnouncement(group.id, announcementDraft.trim());
      setAnnouncementDraft('');
      setEditingAnnouncementId(null);
    } catch (error) {
      Alert.alert('发布失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(null); }
  }

  async function toggleGroupPush() {
    if (busy) return;
    const next = !group.push_enabled;
    setBusy('push');
    try {
      if (next) {
        if (!token) throw new Error('登录已失效，请重新登录');
        const result = await ensureGroupPushRegistered(token, { requestPermission: true, force: true });
        if (!result.ok) {
          if (result.reason === 'permission_denied' || result.reason === 'permission_required') {
            Alert.alert('系统通知未开启', '请在系统设置中允许时纪流发送通知；应用内通知不受影响。');
          } else {
            Alert.alert('系统推送未开启', result.message);
          }
          return;
        }
      }
      await controller.changePushPreference(group.id, next);
    } catch (error) {
      Alert.alert('设置失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setBusy(null);
    }
  }

  function deleteAnnouncement(item: GroupAnnouncement) {
    Alert.alert('删除公告', '删除后成员不会收到通知，公告也将移除。', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => {
        setBusy('announcement');
        try { await controller.removeAnnouncement(group.id, item.id); }
        catch (error) { Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  async function inviteByNumber() {
    const value = inviteNumber.trim();
    if (!value) {
      setInviteError(true);
      setInviteMessage('请输入时纪号');
      return;
    }
    if (busy) return;
    setBusy('invite');
    setInviteMessage('');
    setInviteError(false);
    try {
      await controller.inviteByNumber(group.id, value);
      setInviteNumber('');
      setInviteError(false);
      setInviteMessage(`已向 ${value} 发出邀请，等待对方确认。`);
    } catch (error) {
      setInviteError(true);
      setInviteMessage(error instanceof Error ? error.message : '请检查时纪号后重试');
    } finally { setBusy(null); }
  }

  async function resetInviteCode() {
    if (busy) return;
    Alert.alert('重置邀请码', '重置后旧邀请码和旧二维码会立即失效。', [
      { text: '取消', style: 'cancel' },
      { text: '重置', style: 'destructive', onPress: () => { void (async () => {
        setBusy('reset-invite');
        try {
          await controller.resetInvite(group.id);
          setCodeCopied(false);
        }
        catch (error) { Alert.alert('重置失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function copyInviteCode() {
    const code = controller.inviteCode?.invite_code;
    if (!code) return;
    Clipboard.setString(code);
    setCodeCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCodeCopied(false), 1600);
  }

  async function shareInvite() {
    const invite = controller.inviteCode;
    if (!invite) return;
    try {
      await Share.share({
        message: `邀请你加入时纪流群组「${group.name}」\n邀请码：${invite.invite_code}`,
      });
    } catch (error) {
      Alert.alert('分享失败', error instanceof Error ? error.message : '请稍后重试');
    }
  }

  async function handleJoinRequest(item: GroupJoinRequest, approve: boolean) {
    if (busy) return;
    setBusy(`request-${item.id}`);
    try {
      if (approve) await controller.approveJoinRequest(group.id, item.id);
      else await controller.rejectJoinRequest(group.id, item.id);
    } catch (error) {
      Alert.alert('处理失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(null); }
  }

  function changeRole(member: GroupMember, nextRole: 'admin' | 'member') {
    if (busy) return;
    Alert.alert(nextRole === 'admin' ? '设为管理员' : '取消管理员', `确定把 ${member.nickname} ${nextRole === 'admin' ? '设为管理员' : '改为普通成员'}吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '确定', onPress: () => { void (async () => {
        setBusy(`member-${member.user_id}`);
        try { await controller.setMemberRole(group.id, member.user_id, nextRole); }
        catch (error) { Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function removeMember(member: GroupMember) {
    if (busy) return;
    Alert.alert('移出成员', `确定把 ${member.nickname} 移出群组吗？移出后对方会立即失去群内容访问权限。`, [
      { text: '取消', style: 'cancel' },
      { text: '移出', style: 'destructive', onPress: () => { void (async () => {
        setBusy(`member-${member.user_id}`);
        try { await controller.removeMember(group.id, member.user_id); }
        catch (error) { Alert.alert('移出失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function transferOwner(member: GroupMember) {
    if (busy) return;
    const nextRole = member.role === 'admin' ? '管理员' : '普通成员';
    Alert.alert('移交群主', `确定将群主移交给 ${member.nickname} 吗？移交后你将变为${nextRole}。`, [
      { text: '取消', style: 'cancel' },
      { text: '确认移交', style: 'destructive', onPress: () => { void (async () => {
        setBusy(`member-${member.user_id}`);
        try { await controller.transferOwner(group.id, member.user_id); setSection('members'); }
        catch (error) { Alert.alert('移交失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function leaveGroup() {
    if (busy) return;
    Alert.alert('退出群组', '退出后无法查看群内容，再次加入按当前加入方式处理。', [
      { text: '取消', style: 'cancel' },
      { text: '退出', style: 'destructive', onPress: () => { void (async () => {
        setBusy('leave');
        try { await controller.leave(group.id); modalRef.current?.close(onLeftOrDissolved); }
        catch (error) { Alert.alert('退出失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function dissolveGroup() {
    if (busy) return;
    Alert.alert('解散群组', '群组及群内日程、待办、附件将永久删除，成员会收到通知。', [
      { text: '取消', style: 'cancel' },
      { text: '永久解散', style: 'destructive', onPress: () => { void (async () => {
        setBusy('dissolve');
        try { await controller.dissolve(group.id); modalRef.current?.close(onLeftOrDissolved); }
        catch (error) { Alert.alert('解散失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function goBack() {
    if (busy) return;
    if (section === 'root' || section === initialSection) {
      modalRef.current?.close();
      return;
    }
    setSectionDirection('back');
    setSection('root');
  }

  return <GroupScreenModal ref={modalRef} onClose={onClose} onHardwareBack={goBack}>
    <PageTransition routeKey={section} direction={sectionDirection} screenWidth={width} style={gs.modalSafe}>
      <GroupModalSafeArea style={gs.modalSafe}>
      <View style={gs.pageHeader}>
        <Pressable disabled={busy != null} onPress={goBack} style={gs.headerButton} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color={inkStrong} /></Pressable>
        <Text style={gs.pageHeaderCenterTitle}>{SECTION_TITLES[section]}</Text>
        <View style={gs.headerButton} />
      </View>
      <ScrollView contentContainerStyle={gs.modalScroll} keyboardShouldPersistTaps="handled">
        {section === 'root' && <>
          <View style={gs.manageProfileCard}>
            <GroupAvatar name={group.name} url={group.avatar_url} size={48} />
            <View style={gs.rowGrow}>
              <Text style={gs.rowTitle} numberOfLines={1}>{group.name}</Text>
              <Text style={gs.rowSubtitle}>{group.member_count} 位成员 · {groupRoleLabel(group.role)}</Text>
            </View>
          </View>
          <Text style={gs.manageSectionLabel}>群组</Text>
          <View style={gs.listCard}>
            <ManageRow icon="information-outline" label="群信息" onPress={() => openSection('info')} />
            <ManageRow icon="bullhorn-outline" label="群公告" divider onPress={() => openSection('announcements')} />
            {canManage && <ManageRow icon="account-clock-outline" label="入群申请" badge={joinRequests.length} divider onPress={() => openSection('join')} />}
            {canManage && <ManageRow icon="account-multiple-outline" label="成员管理" divider onPress={() => openSection('members')} />}
            {canManage && <ManageRow icon="account-plus-outline" label="邀请成员" divider onPress={() => openSection('invite')} />}
          </View>
          <Text style={gs.manageSectionLabel}>通知</Text>
          <View style={gs.listCard}>
            <ManageRow icon="tune-variant" label="消息通知" onPress={() => openSection('settings')} />
          </View>
          <Text style={gs.manageSectionLabel}>其他</Text>
          <View style={gs.listCard}>
            <ManageRow
              icon={isOwner ? 'delete-outline' : 'exit-run'}
              label={isOwner ? '解散群组' : '退出群组'}
              danger
              disabled={busy != null}
              onPress={isOwner ? dissolveGroup : leaveGroup}
            />
          </View>
        </>}

        {section === 'info' && <>
          <Pressable disabled={!canManage || avatarBusy} onPress={() => void changeAvatar()} style={[gs.manageProfileCard, { marginBottom: 12 }]} accessibilityRole="button">
            <GroupAvatar name={name || group.name} url={group.avatar_url} size={48} />
            <View style={gs.rowGrow}>
              <Text style={gs.rowTitle}>{name || group.name}</Text>
              <Text style={gs.rowSubtitle}>{avatarBusy ? '头像上传中…' : canManage ? '点击更换群头像' : groupRoleLabel(group.role)}{canManage ? ` · ${groupRoleLabel(group.role)}` : ''}</Text>
            </View>
            {canManage && <MaterialDesignIcons name="camera-outline" size={22} color={iconMuted} />}
          </Pressable>
          <View style={gs.formGroup}>
            <Text style={gs.formLabel}>群名称</Text>
            <TextInput editable={canManage} value={name} onChangeText={setName} maxLength={100} style={[gs.formInput, !canManage && { color: '#666666' }]} />
          </View>
          <View style={gs.formGroup}>
            <Text style={gs.formLabel}>群简介</Text>
            <TextInput editable={canManage} value={description} onChangeText={setDescription} maxLength={1000} multiline placeholder="选填" style={[gs.formInput, gs.formMultiline, !canManage && { color: '#666666' }]} />
          </View>
          <View style={gs.formGroup}>
            <Text style={gs.formLabel}>加入方式</Text>
            <Pressable disabled={!canManage} onPress={chooseJoinMode} style={[gs.formInput, gs.inlineRow]} accessibilityRole="button">
              <Text style={gs.formSelectValue}>{groupJoinModeLabel(joinMode)}</Text>
              {canManage && <MaterialDesignIcons name="chevron-down" size={20} color={iconMuted} />}
            </Pressable>
          </View>
          {canManage && <Pressable disabled={busy != null || !name.trim()} onPress={() => void saveInfo()} style={[gs.primaryButton, (busy != null || !name.trim()) && gs.primaryButtonDisabled]} accessibilityRole="button">
            <Text style={gs.primaryButtonText}>{busy === 'info' ? '保存中…' : '保存群信息'}</Text>
          </Pressable>}
        </>}

        {section === 'announcements' && <>
          {canManage && <View style={gs.formGroupFirst}>
            <Text style={gs.formLabel}>{editingAnnouncementId != null ? '修改公告' : '发布公告'}</Text>
            <TextInput value={announcementDraft} onChangeText={setAnnouncementDraft} multiline maxLength={2000} placeholder="请输入公告内容，发布后会通知全体成员" style={[gs.formInput, gs.formMultiline]} />
            <View style={gs.smallButtonRow}>
              {editingAnnouncementId != null && <Pressable disabled={busy != null} onPress={() => { setEditingAnnouncementId(null); setAnnouncementDraft(''); }} style={[gs.actionButton, { flex: 1 }]}><Text style={gs.actionButtonText}>取消修改</Text></Pressable>}
              <Pressable disabled={busy != null || !announcementDraft.trim()} onPress={() => void saveAnnouncement()} style={[gs.actionButton, gs.actionButtonPrimary, { flex: 1 }, (busy != null || !announcementDraft.trim()) && gs.actionButtonDisabled]}><Text style={gs.actionButtonPrimaryText}>{busy === 'announcement' ? '提交中…' : editingAnnouncementId != null ? '保存修改' : '发布公告'}</Text></Pressable>
            </View>
          </View>}
          <Text style={gs.manageSectionLabel}>历史公告</Text>
          {announcements.length === 0 ? <View style={gs.emptyCard}><Text style={gs.emptyText}>暂无历史公告</Text></View> : announcements.map(item => <View key={item.id} style={gs.contentCard}>
            <Text style={gs.cardMeta}>{item.author_nickname} · {shortDateTime(item.updated_at || item.created_at)}</Text>
            <Text style={[gs.announcementText, { marginTop: 7 }]}>{item.content}</Text>
            {canManage && <View style={gs.smallButtonRow}>
              <Pressable onPress={() => { setEditingAnnouncementId(item.id); setAnnouncementDraft(item.content); }} style={gs.smallButton}><Text style={gs.smallButtonText}>修改</Text></Pressable>
              <Pressable onPress={() => deleteAnnouncement(item)} style={gs.smallButton}><Text style={[gs.smallButtonText, gs.dangerText]}>删除</Text></Pressable>
            </View>}
          </View>)}
        </>}

        {section === 'invite' && <>
          <View style={gs.inviteIdentity}>
            <GroupAvatar name={group.name} url={group.avatar_url} size={48} />
            <View style={gs.rowGrow}>
              <Text style={gs.inviteIdentityTitle} numberOfLines={1}>{group.name}</Text>
              <Text style={gs.inviteIdentityMeta}>{group.member_count} 位成员 · 邀请新成员加入</Text>
            </View>
          </View>

          <View style={gs.inviteShareCard}>
            <Text style={gs.inviteShareTitle}>扫码或邀请码加入</Text>
            {controller.inviteCode ? <>
              <View style={gs.inviteShareBody}>
                <GroupQrCode value={controller.inviteCode.qr_payload} maxSize={112} compact />
                <View style={gs.inviteCodePane}>
                  <Text style={gs.inviteCodeLabel}>群邀请码</Text>
                  <Text selectable numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68} style={gs.inviteCodeValue}>{controller.inviteCode.invite_code}</Text>
                  <View style={gs.inviteCodeActions}>
                    <Pressable onPress={copyInviteCode} style={({ pressed }) => [gs.inviteMiniButton, pressed && gs.inviteMiniButtonPressed]} accessibilityRole="button" accessibilityLabel="复制群邀请码">
                      <MaterialDesignIcons name={codeCopied ? 'check' : 'content-copy'} size={14} color={textSecondaryDeep} />
                      <Text style={gs.inviteMiniButtonText}>{codeCopied ? '已复制' : '复制'}</Text>
                    </Pressable>
                    <Pressable onPress={() => void shareInvite()} style={({ pressed }) => [gs.inviteMiniButton, pressed && gs.inviteMiniButtonPressed]} accessibilityRole="button" accessibilityLabel="分享群邀请">
                      <MaterialDesignIcons name="share-variant-outline" size={14} color={textSecondaryDeep} />
                      <Text style={gs.inviteMiniButtonText}>分享</Text>
                    </Pressable>
                  </View>
                  <Pressable disabled={busy != null} onPress={() => void resetInviteCode()} style={gs.inviteResetButton} accessibilityRole="button">
                    <Text style={gs.inviteResetLink}>{busy === 'reset-invite' ? '重置中…' : '重置邀请码'}</Text>
                  </Pressable>
                </View>
              </View>
            </> : <Text style={gs.inviteLoading}>正在加载邀请信息…</Text>}
          </View>

          <View style={gs.inviteIdCard}>
            <Text style={gs.inviteIdTitle}>用时纪号邀请</Text>
            <View style={gs.inviteIdRow}>
              <TextInput
                value={inviteNumber}
                onChangeText={value => { setInviteNumber(value); if (inviteMessage) { setInviteMessage(''); setInviteError(false); } }}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="请输入时纪号"
                placeholderTextColor={textPlaceholder}
                style={gs.inviteIdInput}
              />
              <Pressable disabled={busy != null} onPress={() => void inviteByNumber()} style={[gs.inviteIdButton, busy != null && gs.actionButtonDisabled]} accessibilityRole="button">
                <Text style={gs.inviteIdButtonText}>{busy === 'invite' ? '发送中…' : '邀请'}</Text>
              </Pressable>
            </View>
            {!!inviteMessage && <Text style={[gs.inviteFeedback, inviteError && gs.inviteFeedbackError]}>{inviteMessage}</Text>}
          </View>
        </>}

        {section === 'join' && <>
          <Text style={gs.sectionTitle}>待审核申请（{joinRequests.length}）</Text>
          {joinRequests.length === 0 ? <View style={gs.emptyCard}><Text style={gs.emptyText}>暂无待审核申请</Text></View> : <View style={gs.listCard}>
            {joinRequests.map((item, index) => <View key={item.id} style={[gs.row, index < joinRequests.length - 1 && gs.rowDivider, { alignItems: 'flex-start' }]}>
              <View style={gs.rowGrow}>
                <Text style={gs.rowTitle}>{item.nickname}</Text>
                <Text style={gs.rowSubtitle}>{[groupMemberNumberLabel(item.nickname, item.chronoflow_number), item.source === 'rejoin' ? '重新加入' : item.source === 'qr' ? '扫码申请' : '邀请码申请'].filter(Boolean).join(' · ')}</Text>
                <Text style={gs.rowMeta}>{shortDateTime(item.created_at)}</Text>
                <View style={gs.smallButtonRow}>
                  <Pressable disabled={busy != null} onPress={() => void handleJoinRequest(item, true)} style={gs.smallButton}><Text style={gs.smallButtonText}>通过</Text></Pressable>
                  <Pressable disabled={busy != null} onPress={() => void handleJoinRequest(item, false)} style={gs.smallButton}><Text style={[gs.smallButtonText, gs.dangerText]}>拒绝</Text></Pressable>
                </View>
              </View>
            </View>)}
          </View>}
        </>}

        {section === 'members' && <>
          <Text style={gs.sectionTitle}>群成员（{activeMembers.length}） · 管理员 {activeAdmins + 1}/5（含群主）</Text>
          <View style={gs.listCard}>
            {activeMembers.map((member, index) => {
              const isTargetOwner = member.role === 'owner' || member.user_id === group.owner_id;
              const isSelf = member.user_id === currentUserId;
              const canChangeRole = isOwner && !isTargetOwner && !isSelf;
              const canTransferOwner = isOwner && !isTargetOwner && !isSelf;
              const canRemove = !isTargetOwner && !isSelf
                && (isOwner || (group.role === 'admin' && member.role === 'member'));
              const manageable = canChangeRole || canTransferOwner || canRemove;
              const numberLine = groupMemberNumberLabel(member.nickname, member.chronoflow_number);
              return <View key={member.user_id} style={[gs.row, index < activeMembers.length - 1 && gs.rowDivider, { alignItems: 'flex-start' }]}>
                <GroupAvatar name={member.nickname} url={member.avatar_url} size={40} />
                <View style={gs.rowGrow}>
                  <Text style={gs.rowTitle}>{member.nickname} <Text style={gs.muted}>· {groupRoleLabel(member.role)}</Text></Text>
                  {numberLine ? <Text style={gs.rowSubtitle}>{numberLine}</Text> : null}
                  {manageable && <View style={gs.smallButtonRow}>
                    {canChangeRole && member.role === 'member' && <Pressable disabled={busy != null || activeAdmins + 1 >= 5} onPress={() => changeRole(member, 'admin')} style={[gs.smallButton, activeAdmins + 1 >= 5 && gs.actionButtonDisabled]}><Text style={gs.smallButtonText}>设为管理员</Text></Pressable>}
                    {canChangeRole && member.role === 'admin' && <Pressable disabled={busy != null} onPress={() => changeRole(member, 'member')} style={gs.smallButton}><Text style={gs.smallButtonText}>取消管理员</Text></Pressable>}
                    {canTransferOwner && <Pressable disabled={busy != null} onPress={() => transferOwner(member)} style={gs.smallButton}><Text style={gs.smallButtonText}>移交群主</Text></Pressable>}
                    {canRemove && <Pressable disabled={busy != null} onPress={() => removeMember(member)} style={gs.smallButton}><Text style={[gs.smallButtonText, gs.dangerText]}>移出</Text></Pressable>}
                  </View>}
                </View>
              </View>;
            })}
          </View>
          {isOwner && <Text style={[gs.helper, { marginTop: 12 }]}>群主可设置管理员、移出成员或转让群主。</Text>}
          {group.role === 'admin' && <Text style={[gs.helper, { marginTop: 12 }]}>管理员只能移出普通成员，管理员身份由群主设置。</Text>}
        </>}

        {section === 'settings' && <>
          <View style={gs.listCard}>
            <Pressable
              disabled={busy != null}
              onPress={() => void toggleGroupPush()}
              style={gs.toggleRow}
              accessibilityRole="switch"
              accessibilityState={{ checked: group.push_enabled, disabled: busy != null }}
            >
              <View style={gs.toggleCopy}>
                <Text style={gs.toggleTitle}>系统推送</Text>
                <Text style={gs.toggleSub}>应用关闭时也能收到重要群通知</Text>
              </View>
              <View style={[gs.switch, group.push_enabled && gs.switchOn]}>
                <View style={[gs.switchKnob, group.push_enabled && gs.switchKnobOn]} />
              </View>
            </Pressable>
          </View>
          <Text style={[gs.helper, { marginTop: 11, marginHorizontal: 3 }]}>关闭系统推送后，应用内通知仍会保留。</Text>
        </>}
      </ScrollView>
      </GroupModalSafeArea>
    </PageTransition>
  </GroupScreenModal>;
}
