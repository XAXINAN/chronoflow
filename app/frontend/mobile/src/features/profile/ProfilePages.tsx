import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../../shared/styles/appStyles';
import { useAppDialog } from '../../shared/components/AppDialog';
import { muted, success } from '../../shared/styles/theme';
import type { AccountProfile } from '../../shared/models/api';
import { UserAvatar } from '../../shared/components/UserAvatar';

/** 默认头像：无上传头像时显示的人像剪影 */
export function DefaultAvatar({ size = 34 }: { size?: number }) {
  return <MaterialDesignIcons name="account" size={size} color="#b9c0ba" />;
}

/** 一行只读信息 */
export function InfoRow({ label, value, last, valueColor }: { label: string; value: string; last?: boolean; valueColor?: string }) {
  return (
    <View style={[styles.profileRow, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.profileLabel}>{label}</Text>
      <Text style={[styles.profileValue, valueColor ? { color: valueColor } : null]}>{value}</Text>
    </View>
  );
}

/** 一行可点击入口 */
export function NavRow({ icon, label, value, onPress, last }: { icon: React.ComponentProps<typeof MaterialDesignIcons>['name']; label: string; value?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.profileMenuRow, last && styles.profileMenuRowLast]}>
      <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: '#f1f1f1', alignItems: 'center', justifyContent: 'center', marginRight: 11 }}><MaterialDesignIcons name={icon} size={18} color="#555555" /></View>
      <Text style={styles.profileMenuLabel}>{label}</Text>
      <Text style={styles.profileMenuValue}>{value || ''}</Text>
      <MaterialDesignIcons name="chevron-right" size={22} color="#b0b0b0" />
    </Pressable>
  );
}

/** 危险操作卡片 */
export function DangerCard({ title, description, action, onPress, disabled }: { title: string; description: string; action: string; onPress: () => void; disabled?: boolean }) {
  return (
    <View style={styles.dangerZone}>
      <View style={styles.dangerCopy}>
        <Text style={styles.dangerTitle}>{title}</Text>
        <Text style={styles.dangerDescription}>{description}</Text>
      </View>
      <Pressable style={styles.dangerButton} onPress={onPress} disabled={disabled}>
        <Text style={styles.dangerButtonText}>{action}</Text>
      </Pressable>
    </View>
  );
}

/** 账号与安全：账号资料 + 注销/撤回 */
export function AccountSecurityPage(props: {
  account: AccountProfile | null;
  onEditNickname: () => void;
  onEditPhone: () => void;
  onEditEmail: () => void;
  onEditRealName: () => void;
  onWithdrawConsent: () => void;
  onRequestDeletion: () => void;
}) {
  const Alert = useAppDialog();
  const { account, onEditNickname, onEditPhone, onEditEmail, onEditRealName, onWithdrawConsent, onRequestDeletion } = props;
  return (
    <>
      <Text style={styles.profileSectionTitle}>账号资料</Text>
      <View style={styles.profileCard}>
        <Pressable onPress={onEditNickname} style={styles.profileRow}>
          <Text style={styles.profileLabel}>昵称</Text>
          <Text style={styles.profileValue}>{account?.nickname || '—'} <MaterialDesignIcons name="chevron-right" size={17} color="#b0b0b0" /></Text>
        </Pressable>
        <Pressable onPress={onEditPhone} style={styles.profileRow}>
          <Text style={styles.profileLabel}>手机号</Text>
          <Text style={styles.profileValue}>{account?.phone || '—'} <MaterialDesignIcons name="chevron-right" size={17} color="#b0b0b0" /></Text>
        </Pressable>
        <InfoRow label="账号 ID" value={String(account?.id ?? '—')} />
      </View>

      <Text style={styles.profileSectionTitle}>联系方式与认证</Text>
      <View style={styles.profileCard}>
        <NavRow icon="email-outline" label="邮箱" value={account?.email || '未绑定'} onPress={onEditEmail} />
        <NavRow icon="shield-check-outline" label="实名认证" value={account?.real_name_verified ? account.real_name || '已认证' : '未认证'} onPress={onEditRealName} last />
      </View>

      <Text style={styles.profileSectionTitle}>注销与撤回同意</Text>
      <DangerCard
        title="撤回同意并注销账号"
        description="立即注销并删除关联数据，不可恢复"
        action="撤回"
        onPress={() => Alert.alert(
          '撤回同意并注销账号',
          '撤回后，时纪流将无法继续处理账号登录、日程/待办同步，因此会立即注销账号并删除个人数据。此操作不可恢复。组织反馈与部门审计等履职记录会在 24 个月保留期内保留、平台审计保留 12 个月，但不再关联你的身份。若只想退出账号，请返回设置页使用「退出登录」。',
          [{ text: '取消', style: 'cancel' }, { text: '确认撤回并注销', style: 'destructive', onPress: onWithdrawConsent }],
        )}
      />
      <DangerCard
        title="注销账号"
        description="永久删除个人数据；组织履职记录按期限去标识保留"
        action="注销"
        onPress={onRequestDeletion}
      />
    </>
  );
}

/** 个人资料：从「我的」顶部身份卡进入，集中展示与编辑全部身份信息 */
export function PersonalProfilePage(props: {
  account: AccountProfile | null;
  onEditAvatar: () => void;
  onEditNickname: () => void;
  onEditPhone: () => void;
  onEditEmail: () => void;
  onRealName: () => void;
}) {
  const { account, onEditAvatar, onEditNickname, onEditPhone, onEditEmail, onRealName } = props;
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
            <MaterialDesignIcons name="chevron-right" size={22} color="#b0b0b0" />
          </View>
        </Pressable>
        <Pressable onPress={onEditNickname} style={styles.profileRow}>
          <Text style={styles.profileLabel}>昵称</Text>
          <Text style={styles.profileValue}>{account?.nickname || '—'} <MaterialDesignIcons name="chevron-right" size={17} color="#b0b0b0" /></Text>
        </Pressable>
        <Pressable onPress={onEditPhone} style={styles.profileRow}>
          <Text style={styles.profileLabel}>手机号</Text>
          <Text style={styles.profileValue}>{account?.phone || '—'} <MaterialDesignIcons name="chevron-right" size={17} color="#b0b0b0" /></Text>
        </Pressable>
        <Pressable onPress={onEditEmail} style={styles.profileRow}>
          <Text style={styles.profileLabel}>邮箱</Text>
          <Text style={styles.profileValue}>{account?.email || '未绑定'} <MaterialDesignIcons name="chevron-right" size={17} color="#b0b0b0" /></Text>
        </Pressable>
        <Pressable onPress={onRealName} style={styles.profileRow}>
          <Text style={styles.profileLabel}>实名认证</Text>
          <Text style={[styles.profileValue, verified && { color: success }]}>{realNameValue} <MaterialDesignIcons name="chevron-right" size={17} color="#b0b0b0" /></Text>
        </Pressable>
        {verified && <InfoRow label="身份证号" value={account?.real_name_id_number_masked || '—'} />}
        <InfoRow label="账号 ID" value={String(account?.id ?? '—')} last />
      </View>
    </>
  );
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
      <Text style={styles.profileSectionTitle}>昵称</Text>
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
      <Text style={styles.profileSectionTitle}>实名认证</Text>
      <View style={styles.profileCard}>
        {verified && (
          <>
            <InfoRow label="真实姓名" value={account?.real_name || '—'} />
            <InfoRow label="身份证号" value={account?.real_name_id_number_masked || '—'} />
          </>
        )}
        <InfoRow label="认证状态" value={status} last={!verified} valueColor={verified ? success : undefined} />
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
