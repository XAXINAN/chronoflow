import * as themeTokens from '../../shared/styles/theme';
import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../../shared/styles/appStyles';
import { muted, success } from '../../shared/styles/theme';
import type { AccountProfile } from '../../shared/models/api';
import { UserAvatar } from '../../shared/components/UserAvatar';

/** 默认头像：无上传头像时显示的人像剪影 */
export function DefaultAvatar({ size = 34 }: { size?: number }) {
  return <MaterialDesignIcons name="account" size={size} color={themeTokens.avatarIcon} />;
}

/** 一行只读信息 */
export function InfoRow({ label, value, last, valueColor }: { label: string; value: string; last?: boolean; valueColor?: string }) {
  return (
    <View style={[styles.profileRow, last && styles.profileRowLast]}>
      <Text style={styles.profileLabel}>{label}</Text>
      <Text style={[styles.profileValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

/** 一行可点击入口 */
export function NavRow({ icon, label, value, onPress, last }: { icon: React.ComponentProps<typeof MaterialDesignIcons>['name']; label: string; value?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.profileMenuRow, last && styles.profileMenuRowLast]}>
      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: themeTokens.surfaceAlt2, alignItems: 'center', justifyContent: 'center', marginRight: 11 }}><MaterialDesignIcons name={icon} size={18} color={themeTokens.textDarkMuted} /></View>
      <Text style={styles.profileMenuLabel}>{label}</Text>
      <Text style={styles.profileMenuValue}>{value || ''}</Text>
      <MaterialDesignIcons name="chevron-right" size={22} color={themeTokens.textDisabledLight} />
    </Pressable>
  );
}

/** 个人资料：从「我的」顶部身份卡进入，集中展示与编辑全部身份信息 */
export function PersonalProfilePage(props: {
  account: AccountProfile | null;
  onEditAvatar: () => void;
  onEditNickname: () => void;
  onEditNumber: () => void;
  onEditPhone: () => void;
  onEditEmail: () => void;
  onRealName: () => void;
}) {
  const { account, onEditAvatar, onEditNickname, onEditNumber, onEditPhone, onEditEmail, onRealName } = props;
  const verified = Boolean(account?.real_name_verified);
  const realNameValue = verified
    ? account?.real_name || '已认证'
    : account?.real_name_status === 'pending' ? '认证处理中' : '未认证';
  const displayName = account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : '时纪流用户');
  return (
    <>
      <View style={styles.profileCard}>
        <Pressable onPress={onEditAvatar} style={styles.profileRow} accessibilityRole="button" accessibilityLabel="更换头像">
          <Text style={styles.profileLabel}>头像</Text>
          <View style={styles.avatarRowValue}>
            <UserAvatar url={account?.avatar_url} size={28} boxSize={36} />
            <MaterialDesignIcons name="chevron-right" size={22} color={themeTokens.textDisabledLight} />
          </View>
        </Pressable>
        <Pressable onPress={onEditNickname} style={styles.profileRow}>
          <Text style={styles.profileLabel}>昵称</Text>
          <Text style={styles.profileValue}>{account?.nickname || '—'} <MaterialDesignIcons name="chevron-right" size={17} color={themeTokens.textDisabledLight} /></Text>
        </Pressable>
        <Pressable onPress={onEditPhone} style={styles.profileRow}>
          <Text style={styles.profileLabel}>手机号</Text>
          <Text style={styles.profileValue}>{account?.phone || '—'} <MaterialDesignIcons name="chevron-right" size={17} color={themeTokens.textDisabledLight} /></Text>
        </Pressable>
        <Pressable onPress={onEditEmail} style={styles.profileRow}>
          <Text style={styles.profileLabel}>邮箱</Text>
          <Text style={styles.profileValue}>{account?.email || '未绑定'} <MaterialDesignIcons name="chevron-right" size={17} color={themeTokens.textDisabledLight} /></Text>
        </Pressable>
        <Pressable onPress={onRealName} style={styles.profileRow}>
          <Text style={styles.profileLabel}>实名认证</Text>
          <Text style={[styles.profileValue, verified && { color: success }]}>{realNameValue} <MaterialDesignIcons name="chevron-right" size={17} color={themeTokens.textDisabledLight} /></Text>
        </Pressable>
        {verified && <InfoRow label="身份证号" value={account?.real_name_id_number_masked || '—'} />}
        <Pressable onPress={onEditNumber} style={[styles.profileRow, styles.profileRowLast]} accessibilityRole="button">
          <Text style={styles.profileLabel}>时纪号</Text>
          <Text style={styles.profileValue}>{account?.chronoflow_number || '—'} <MaterialDesignIcons name="chevron-right" size={17} color={themeTokens.textDisabledLight} /></Text>
        </Pressable>
      </View>
    </>
  );
}

export function ChronoflowNumberPage(props: {
  draft: string; setDraft: (value: string) => void; hint: string; busy: boolean;
  coolingDown: boolean; availableAt: Date | null; onSave: () => void;
}) {
  const { draft, setDraft, hint, busy, coolingDown, availableAt, onSave } = props;
  const disabled = !/^[A-Za-z0-9_]{6,20}$/.test(draft) || busy || coolingDown;
  return <View style={styles.profileCard}>
    <TextInput value={draft} onChangeText={setDraft} maxLength={20} autoCapitalize="none" autoCorrect={false} placeholder="请输入时纪号" style={styles.profileInput} />
    <Text style={styles.profileCaption}>{coolingDown && availableAt
      ? `下次可修改：${availableAt.toLocaleDateString('zh-CN')}`
      : '6 至 20 位字母、数字或下划线，区分大小写；每年可修改一次'}</Text>
    {!!hint && <Text style={styles.profileHint}>{hint}</Text>}
    <Pressable disabled={disabled} onPress={onSave} style={[styles.profileAction, disabled && styles.profileActionDisabled]}>
      <Text style={styles.profileActionText}>{busy ? '保存中…' : '保存时纪号'}</Text>
    </Pressable>
  </View>;
}

/** 昵称修改 */
export function NicknamePage(props: {
  draft: string; setDraft: (v: string) => void;
  hint: string; busy: boolean; coolingDown: boolean;
  availableAt: Date | null; onSave: () => void;
}) {
  const { draft, setDraft, hint, busy, coolingDown, availableAt, onSave } = props;
  const disabled = !draft.trim() || busy || coolingDown;
  return (
    <>
      <View style={styles.profileCard}>
        <TextInput value={draft} onChangeText={setDraft} maxLength={20} placeholder="请输入昵称" style={styles.profileInput} />
        <Text style={styles.profileCaption}>
          {coolingDown && availableAt
            ? `下次可修改：${availableAt.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
            : '昵称每 3 天可修改一次'}
        </Text>
        {!!hint && <Text style={[styles.profileHint, hint.includes('更新') && { color: success }]}>{hint}</Text>}
        <Pressable disabled={disabled} onPress={onSave} style={[styles.profileAction, disabled && styles.profileActionDisabled]}>
          <Text style={styles.profileActionText}>{busy ? '保存中…' : '保存昵称'}</Text>
        </Pressable>
      </View>
    </>
  );
}

/** 实名认证 */
export function RealNamePage(props: {
  account: AccountProfile | null;
  busy: boolean;
  onStart: () => void;
  onRefresh: () => void;
}) {
  const { account, busy, onStart, onRefresh } = props;
  const verified = Boolean(account?.real_name_verified);
  const status = verified ? '已认证'
    : account?.real_name_status === 'pending' ? '认证处理中'
    : account?.real_name_configured ? '未认证' : '暂不可用';
  return (
    <>
      <View style={styles.profileCard}>
        {verified && (
          <>
            <InfoRow label="真实姓名" value={account?.real_name || '—'} />
            <InfoRow label="身份证号" value={account?.real_name_id_number_masked || '—'} />
          </>
        )}
        <InfoRow label="认证状态" value={status} last valueColor={verified ? success : undefined} />
        {!verified && account?.real_name_configured && (
          <View style={styles.realNameActions}>
            {account?.real_name_status !== 'pending'
              ? <Pressable onPress={onStart} style={[styles.profileAction, { flex: 1 }]}><Text style={styles.profileActionText}>开始认证</Text></Pressable>
              : <Pressable disabled={busy} onPress={onRefresh} style={[styles.profileAction, styles.realNameRefresh, { flex: 1 }]}><Text style={styles.profileActionText}>{busy ? '查询中…' : '查询认证结果'}</Text></Pressable>}
          </View>
        )}
      </View>
    </>
  );
}
