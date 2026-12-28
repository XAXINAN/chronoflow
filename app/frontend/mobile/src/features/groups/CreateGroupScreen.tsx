import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { GroupJoinMode, GroupSummary } from '../../shared/models/api';
import { iconMuted } from '../../shared/styles/theme';
import { chooseAndUploadGroupAvatar } from './groupService';
import { groupJoinModeLabel } from './groupFormat';
import { GroupAvatar, GroupPageHeader } from './GroupPageHeader';
import { groupStyles as gs } from './groupStyles';

type Props = {
  token: string | null;
  onBack: () => void;
  onCreate: (input: { name: string; description?: string | null; join_mode: GroupJoinMode; announcement?: string | null; avatar_attachment_id?: number | null }) => Promise<GroupSummary>;
  onCreated: (group: GroupSummary) => void;
};

export function CreateGroupScreen({ token, onBack, onCreate, onCreated }: Props) {
  const Alert = useAppDialog();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [joinMode, setJoinMode] = useState<GroupJoinMode>('direct');
  const [avatar, setAvatar] = useState<{ id: number; url: string | null } | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  function chooseJoinMode() {
    Alert.alert('加入方式', undefined, [
      { text: '直接加入', secondary: true, onPress: () => setJoinMode('direct') },
      { text: '管理员审核', secondary: true, onPress: () => setJoinMode('approval') },
      { text: '取消', style: 'cancel' },
    ]);
  }

  async function chooseAvatar() {
    if (!token || avatarBusy) return;
    setAvatarBusy(true);
    try {
      const uploaded = await chooseAndUploadGroupAvatar(token);
      if (uploaded) setAvatar({ id: uploaded.id, url: uploaded.url });
    } catch (error) {
      Alert.alert('头像上传失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function submit() {
    if (saving) return;
    if (!name.trim()) { Alert.alert('请填写群名称'); return; }
    setSaving(true);
    try {
      const created = await onCreate({
        name: name.trim(),
        description: description.trim() || null,
        join_mode: joinMode,
        announcement: announcement.trim() || null,
        avatar_attachment_id: avatar?.id ?? null,
      });
      onCreated(created);
    } catch (error) {
      Alert.alert('创建失败', error instanceof Error ? error.message : '请稍后重试');
    } finally {
      setSaving(false);
    }
  }

  return <View style={{ flex: 1 }}>
    <GroupPageHeader title="创建群组" onBack={onBack} rightLabel={saving ? '创建中…' : '创建'} onRightPress={() => void submit()} rightDisabled={saving || !name.trim()} />
    <ScrollView contentContainerStyle={gs.compactScroll} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => void chooseAvatar()} disabled={avatarBusy} style={[gs.manageProfileCard, { marginBottom: 12 }]} accessibilityRole="button" accessibilityLabel="设置群头像">
        <GroupAvatar name={name || '群'} url={avatar?.url} size={48} />
        <View style={gs.rowGrow}>
          <Text style={gs.rowTitle}>{avatarBusy ? '头像上传中…' : '群头像'}</Text>
          <Text style={gs.rowSubtitle}>{name.trim() ? '点击更换群头像' : '点击设置群头像'}</Text>
        </View>
        <MaterialDesignIcons name="camera-outline" size={20} color={iconMuted} />
      </Pressable>

      <Text style={gs.formLabel}>群名称 <Text style={gs.dangerText}>*</Text></Text>
      <TextInput value={name} onChangeText={setName} maxLength={100} placeholder="请输入群名称" style={gs.formInput} />

      <View style={gs.formGroup}>
        <Text style={gs.formLabel}>群简介</Text>
        <TextInput value={description} onChangeText={setDescription} maxLength={1000} multiline placeholder="选填" style={[gs.formInput, gs.formMultiline]} />
      </View>

      <View style={gs.formGroup}>
        <Text style={gs.formLabel}>加入方式</Text>
        <Pressable onPress={chooseJoinMode} style={[gs.formInput, gs.inlineRow]} accessibilityRole="button" accessibilityLabel="选择加入方式">
          <Text style={gs.formSelectValue}>{groupJoinModeLabel(joinMode)}</Text>
          <MaterialDesignIcons name="chevron-down" size={20} color={iconMuted} />
        </Pressable>
      </View>

      <View style={gs.formGroup}>
        <Text style={gs.formLabel}>首条公告</Text>
        <TextInput value={announcement} onChangeText={setAnnouncement} maxLength={2000} multiline placeholder="选填，可稍后发布" style={[gs.formInput, gs.formMultiline]} />
      </View>

      <Pressable disabled={saving || !name.trim()} onPress={() => void submit()} style={[gs.primaryButton, (saving || !name.trim()) && gs.primaryButtonDisabled]} accessibilityRole="button">
        <Text style={gs.primaryButtonText}>{saving ? '创建中…' : '创建群组'}</Text>
      </Pressable>
    </ScrollView>
  </View>;
}
