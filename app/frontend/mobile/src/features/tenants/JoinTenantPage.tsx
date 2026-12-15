import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { AccountProfile } from '../../shared/models/api';
import { useJoinTenantController } from './useJoinTenantController';

type Props = {
  token: string;
  account: AccountProfile | null;
  onChanged: () => void;
};

const BINDING_COPY: Record<string, { tone: 'ok' | 'warn' | 'error'; text: string }> = {
  available: { tone: 'ok', text: '可以提交申请' },
  pending: { tone: 'warn', text: '已有待审核申请' },
  already_bound: { tone: 'ok', text: '已绑定' },
  bound_elsewhere: { tone: 'error', text: '已被其他账号绑定' },
  disabled: { tone: 'error', text: '名单记录已停用' },
};

const STATUS_COPY: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
  withdrawn: '已撤回',
};

function formatTime(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function JoinTenantPage({ token, account, onChanged }: Props) {
  const { loading, busy, tenantCode, setTenantCode, personnelNumber, setPersonnelNumber, lookup, setLookup, joined, pendingRequest, recentRequests, search, submit, withdraw } = useJoinTenantController(token, account, onChanged);

  if (loading) {
    return <Text style={styles.loading}>正在加载…</Text>;
  }

  return (
    <View>
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>当前身份</Text>
        {joined ? (
          <View style={[styles.card, styles.joinedCard]}>
            <View style={styles.joinedHeading}>
              <MaterialDesignIcons name="school-outline" size={20} color="#2f6b45" />
              <Text style={styles.joinedTenant}>{joined.tenant_name}</Text>
            </View>
            <Text style={styles.joinedMeta}>租户 ID：{joined.tenant_code} · 学号/工号：{joined.personnel_number}</Text>
            <Text style={styles.joinedMeta}>所属组织：{joined.organizations.join('、') || '暂无生效组织'}</Text>
            <Text style={styles.joinedHint}>日程与待办属于你的个人账号，不会因加入或退出租户而变化。</Text>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.placeholder}>你还没有加入任何租户。加入后可在“我的”里看到所属学校或单位。</Text>
          </View>
        )}
      </View>

      {pendingRequest ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>待审核申请</Text>
          <View style={styles.card}>
            <Text style={styles.detail}>{pendingRequest.tenant_name || '租户'} · {formatTime(pendingRequest.created_at)} 提交</Text>
            <Text style={styles.hint}>请等待老师或管理员核实身份后审核。审核前不会授予任何组织权限。</Text>
            <Pressable disabled={busy} onPress={() => void withdraw(pendingRequest)} style={[styles.secondaryButton, busy && styles.disabled]}>
              <Text style={styles.secondaryText}>撤回申请</Text>
            </Pressable>
          </View>
        </View>
      ) : joined ? null : (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>加入租户</Text>
          <View style={styles.card}>
            <Text style={styles.hint}>向老师或管理员获取租户 ID 与你的学号/工号。租户 ID 和学号只用于定位名单，不能单独证明身份。</Text>
            <TextInput value={tenantCode} editable={!busy} onChangeText={value => { setTenantCode(value.toUpperCase()); setLookup(null); }} placeholder="租户 ID，例如 T3F7K2QM" autoCapitalize="characters" autoCorrect={false} style={styles.input} />
            <TextInput value={personnelNumber} editable={!busy} onChangeText={value => { setPersonnelNumber(value); setLookup(null); }} placeholder="学号 / 工号" autoCapitalize="none" autoCorrect={false} style={styles.input} />
            <Pressable disabled={busy} onPress={() => void search()} style={[styles.primaryButton, busy && styles.disabled]}>
              <Text style={styles.primaryText}>{busy ? '查询中…' : '查找我的名单记录'}</Text>
            </Pressable>

            {lookup && (
              <View style={styles.lookupResult}>
                <View style={styles.lookupRow}>
                  <Text style={styles.lookupLabel}>租户</Text>
                  <Text style={styles.lookupValue}>{lookup.tenant_name}</Text>
                </View>
                <View style={styles.lookupRow}>
                  <Text style={styles.lookupLabel}>名单姓名</Text>
                  <Text style={styles.lookupValue}>{lookup.masked_name}</Text>
                </View>
                <View style={styles.lookupRow}>
                  <Text style={styles.lookupLabel}>学号/工号</Text>
                  <Text style={styles.lookupValue}>{lookup.personnel_number_masked}</Text>
                </View>
                <View style={styles.lookupRow}>
                  <Text style={styles.lookupLabel}>组织</Text>
                  <Text style={styles.lookupValue}>{lookup.organizations.join('、') || '未分配'}</Text>
                </View>
                <Text style={[styles.binding, BINDING_COPY[lookup.binding]?.tone === 'ok' ? styles.bindingOk : lookup.binding === 'pending' ? styles.bindingWarn : styles.bindingError]}>
                  {BINDING_COPY[lookup.binding]?.text ?? lookup.message}
                </Text>
                <Text style={styles.hint}>请确认以上信息是你本人。提交后管理员仍会核实身份。</Text>
                <Pressable disabled={busy || lookup.binding !== 'available'} onPress={() => void submit()} style={[styles.primaryButton, (busy || lookup.binding !== 'available') && styles.disabled]}>
                  <Text style={styles.primaryText}>{busy ? '提交中…' : '确认提交申请'}</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      )}

      {recentRequests.length > 0 && !pendingRequest && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>历史申请</Text>
          <View style={styles.card}>
            {recentRequests.map((item, index) => (
              <View key={item.id} style={[styles.historyRow, index === recentRequests.length - 1 && styles.historyRowLast]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyTitle}>{item.tenant_name || '租户'} · {STATUS_COPY[item.status] ?? item.status}</Text>
                  {!!item.decision_note && <Text style={styles.historyMeta}>{item.decision_note}</Text>}
                </View>
                <Text style={styles.historyTime}>{formatTime(item.reviewed_at || item.created_at)}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 40, textAlign: 'center', color: '#888888' },
  section: { marginBottom: 20 },
  sectionLabel: { fontSize: 12, color: '#8a8a8a', letterSpacing: 0.6, marginBottom: 8, marginLeft: 4 },
  card: { backgroundColor: '#ffffff', borderRadius: 12, padding: 16 },
  joinedCard: { backgroundColor: '#f2f8f3' },
  joinedHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  joinedTenant: { fontSize: 16, fontWeight: '600', color: '#1f4d33' },
  joinedMeta: { fontSize: 13, color: '#3c5a47', lineHeight: 20 },
  joinedHint: { marginTop: 8, fontSize: 12, color: '#6c8474', lineHeight: 18 },
  placeholder: { fontSize: 14, color: '#777777', lineHeight: 21 },
  detail: { fontSize: 14, color: '#333333', marginBottom: 6 },
  hint: { fontSize: 12, color: '#8a8a8a', lineHeight: 18, marginBottom: 12 },
  input: { borderWidth: 1, borderColor: '#e3e3e3', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15, marginBottom: 10, backgroundColor: '#fbfbfb' },
  primaryButton: { backgroundColor: '#242424', borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  secondaryButton: { borderWidth: 1, borderColor: '#e0e0e0', borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  secondaryText: { color: '#555555', fontSize: 14 },
  disabled: { opacity: 0.45 },
  lookupResult: { marginTop: 4, borderTopWidth: 1, borderTopColor: '#f0f0f0', paddingTop: 12 },
  lookupRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  lookupLabel: { fontSize: 13, color: '#8a8a8a' },
  lookupValue: { fontSize: 13, color: '#333333', flexShrink: 1, textAlign: 'right', marginLeft: 12 },
  binding: { fontSize: 13, marginTop: 6, marginBottom: 4 },
  bindingOk: { color: '#2f6b45' },
  bindingWarn: { color: '#9a6b1f' },
  bindingError: { color: '#b3433b' },
  historyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  historyRowLast: { borderBottomWidth: 0 },
  historyTitle: { fontSize: 13, color: '#333333' },
  historyMeta: { fontSize: 12, color: '#8a8a8a', marginTop: 3 },
  historyTime: { fontSize: 11, color: '#a0a0a0', marginLeft: 8 },
});
