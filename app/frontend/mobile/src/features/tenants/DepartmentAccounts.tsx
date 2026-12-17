import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { api } from '../../shared/services/api';
import { useAppDialog } from '../../shared/components/AppDialog';
import { identityClaimRequest } from './identityClaim';

type TenantIdentity = { tenantId: number; code: string; name: string; personnelNumber: string };
type Identity = { id: number; organizationCode: string; organizationName: string; departmentId: number; departmentName: string; personnelNumber: string; role: string };

export function DepartmentAccounts({ token, onChanged, claimMode = false, initialClaimType = 'department', onOpenClaim }: { token: string; onChanged?: () => void; claimMode?: boolean; initialClaimType?: 'department' | 'tenant'; onOpenClaim?: (type: 'department' | 'tenant') => void }) {
  const dialog = useAppDialog();
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [tenantIdentities, setTenantIdentities] = useState<TenantIdentity[]>([]);
  const [tenantIdentitiesError, setTenantIdentitiesError] = useState(false);
  const [claimType, setClaimType] = useState<'department' | 'tenant'>(initialClaimType);
  const [identitiesLoading, setIdentitiesLoading] = useState(true);
  const [identitiesError, setIdentitiesError] = useState(false);
  const [organization, setOrganization] = useState('');
  const [department, setDepartment] = useState('');
  const [number, setNumber] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [unbindId, setUnbindId] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [feedbackId, setFeedbackId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const reload = useCallback(async () => {
    setIdentitiesLoading(true);
    const [departments, tenants] = await Promise.allSettled([api<Identity[]>('/me/department-accounts', token), api<TenantIdentity[]>('/me/tenant-administrators', token)]);
    if (!mounted.current) return;
    if (departments.status === 'fulfilled') { setIdentities(departments.value); setIdentitiesError(false); } else { setIdentitiesError(true); }
    if (tenants.status === 'fulfilled') { setTenantIdentities(tenants.value); setTenantIdentitiesError(false); } else { setTenantIdentitiesError(true); }
    setIdentitiesLoading(false);
  }, [token, dialog]);
  useEffect(() => { void reload(); }, [reload]);
  async function claim() {
    const request = identityClaimRequest(claimType, organization, department, number, password);
    if (!request) {
      dialog.alert('请填写完整', claimType === 'tenant' ? '请输入租户 ID、学号或工号和初始密码。' : '请输入租户 ID、有效的数字部门 ID、学号或工号和初始密码。'); return;
    }
    setBusy(true);
    try {
      await api(request.path, token, { method: 'POST', body: JSON.stringify(request.body) });
      setPassword(''); setNumber(''); await reload();
      if (mounted.current) { onChanged?.(); dialog.alert('申领成功', claimType === 'tenant' ? '租户管理员身份已绑定到当前个人账号。' : '部门身份已绑定到当前个人账号。'); }
    } catch (error) { dialog.alert('申领失败', error instanceof Error ? error.message : '请检查凭证并重试。'); }
    finally { setBusy(false); }
  }
  async function requestUnbind(item: Identity) {
    setBusy(true);
    try {
      await api(`/me/department-accounts/${item.id}/unbind/request-code`, token, { method: 'POST' });
      setUnbindId(item.id); setCode('');
      dialog.alert('验证码已发送', '请输入发送到个人账号手机号的验证码。');
    } catch (error) { dialog.alert('无法解绑', error instanceof Error ? error.message : '请稍后重试。'); }
    finally { setBusy(false); }
  }
  async function unbind(item: Identity) {
    if (!code.trim()) { dialog.alert('请输入验证码'); return; }
    setBusy(true);
    try {
      await api(`/me/department-accounts/${item.id}/unbind`, token, { method: 'POST', body: JSON.stringify({ code: code.trim() }) });
      setUnbindId(null); setCode(''); await reload(); onChanged?.(); dialog.alert('解绑成功', '该部门身份已解除。');
    } catch (error) { dialog.alert('解绑失败', error instanceof Error ? error.message : '请稍后重试。'); }
    finally { setBusy(false); }
  }
  async function submitFeedback(item: Identity) {
    if (!feedback.trim()) { dialog.alert('请输入反馈内容'); return; }
    setBusy(true);
    try {
      await api('/me/organization-feedback',token,{method:'POST',body:JSON.stringify({account_id:item.id,message:feedback.trim()})});
      setFeedbackId(null); setFeedback(''); dialog.alert('已提交', '所属部门及有权限的上级管理员可以处理你的反馈。');
    } catch (error) { dialog.alert('提交失败',error instanceof Error ? error.message : '请稍后重试'); }
    finally { setBusy(false); }
  }
  if (claimMode) return <View style={styles.section}>
    <Text style={[styles.pageSubtitle, { marginTop: 20 }]}>选择身份类型，填写管理员提供的申领信息。</Text>
    <View style={styles.typeSelector} accessibilityRole="radiogroup">
      <Pressable accessibilityRole="radio" accessibilityState={{ checked: claimType === 'department', disabled: busy }} disabled={busy} onPress={() => { setClaimType('department'); setPassword(''); }} style={[styles.typeOption, claimType === 'department' && styles.typeOptionActive]}><Text style={[styles.typeText, claimType === 'department' && styles.typeTextActive]}>部门身份</Text></Pressable>
      <Pressable accessibilityRole="radio" accessibilityState={{ checked: claimType === 'tenant', disabled: busy }} disabled={busy} onPress={() => { setClaimType('tenant'); setPassword(''); }} style={[styles.typeOption, claimType === 'tenant' && styles.typeOptionActive]}><Text style={[styles.typeText, claimType === 'tenant' && styles.typeTextActive]}>租户管理员</Text></Pressable>
    </View>
    <View style={styles.card}>
      <Text style={styles.formLabel}>租户 ID</Text>
      <TextInput accessibilityLabel="租户 ID" value={organization} onChangeText={setOrganization} placeholder="请输入租户 ID" autoCapitalize="characters" autoCorrect={false} editable={!busy} style={styles.input} />
      {claimType === 'department' && <><Text style={styles.formLabel}>部门 ID</Text>
      <TextInput accessibilityLabel="部门 ID" value={department} onChangeText={setDepartment} placeholder="请输入部门 ID" keyboardType="number-pad" editable={!busy} style={styles.input} /></>}
      <Text style={styles.formLabel}>学号 / 工号</Text>
      <TextInput accessibilityLabel="学号或工号" value={number} onChangeText={setNumber} placeholder="请输入学号或工号" autoCapitalize="none" autoCorrect={false} editable={!busy} style={styles.input} />
      <Text style={styles.formLabel}>初始密码</Text>
      <TextInput accessibilityLabel="初始密码" value={password} onChangeText={setPassword} placeholder="请输入初始密码" secureTextEntry autoCapitalize="none" autoCorrect={false} editable={!busy} style={styles.input} />
      <Pressable disabled={busy} onPress={() => void claim()} style={[styles.button, busy && { opacity: 0.5 }]}><Text style={styles.buttonText}>{busy ? '正在添加…' : '确认添加'}</Text></Pressable>
    </View>
  </View>;
  return <View style={styles.section}>
    <View style={styles.sectionHeader}><Text style={styles.heading}>我的租户管理员身份</Text><Pressable onPress={() => onOpenClaim?.('tenant')} accessibilityRole="button" accessibilityLabel="申领租户管理员身份" style={styles.addButton}><MaterialDesignIcons name="plus" size={16} color="#222222" /><Text style={styles.addText}>申领</Text></Pressable></View>
    {identitiesLoading ? <Text style={styles.hint}>加载中…</Text> : tenantIdentitiesError ? <Pressable onPress={() => void reload()} accessibilityRole="button"><Text style={styles.hint}>加载失败，点击重试</Text></Pressable> : tenantIdentities.length ? <View style={styles.card}>
      {tenantIdentities.map(item => <View key={`${item.tenantId}:${item.personnelNumber}`} style={styles.identity}><Text style={styles.title}>{item.name}</Text><Text style={styles.hint}>租户 ID：{item.code} · 工号/学号：{item.personnelNumber}</Text><Text style={styles.hint}>租户管理员</Text></View>)}
    </View> : <Text style={styles.hint}>暂无租户管理员身份。</Text>}
    <View style={styles.sectionHeader}><Text style={styles.heading}>我的部门账号</Text><Pressable onPress={() => onOpenClaim?.('department')} accessibilityRole="button" accessibilityLabel="添加部门账号" style={styles.addButton}><MaterialDesignIcons name="plus" size={16} color="#222222" /><Text style={styles.addText}>添加</Text></Pressable></View>
    {identitiesLoading ? <Text style={styles.hint}>加载中…</Text> : identitiesError ? <Pressable onPress={() => void reload()}><Text style={styles.hint}>加载失败，点击重试</Text></Pressable> : identities.length ? <View style={styles.card}>
      {identities.map(item => <View key={item.id} style={styles.identity}>
        <Text style={styles.title}>{item.organizationName} · {item.departmentName}</Text>
        <Text style={styles.hint}>组织 ID：{item.organizationCode} · 部门 ID：{item.departmentId}</Text>
        <Text style={styles.hint}>学号/工号：{item.personnelNumber} · {item.role === 'primary' ? '主管理员' : item.role === 'admin' ? '管理员' : '成员'}</Text>
        {item.role === 'primary' ? <Text style={styles.hint}>解绑前请先完成主管理员交接。</Text> : item.role === 'admin' ? <Text style={styles.hint}>管理员解绑前须先完成主管理员交接；如需卸任，可请主管理员先撤销你的管理员权限。</Text> : unbindId === item.id ? <View>
          <TextInput accessibilityLabel="短信验证码" value={code} onChangeText={setCode} placeholder="短信验证码" keyboardType="number-pad" editable={!busy} style={styles.input} />
          <Pressable disabled={busy} onPress={() => dialog.alert('确认解绑', `解绑 ${item.organizationName} · ${item.departmentName}？`, [{ text: '取消', style: 'cancel' }, { text: '确认解绑', style: 'destructive', onPress: () => void unbind(item) }])}><Text style={styles.link}>确认解绑</Text></Pressable>
        </View> : <Pressable disabled={busy} onPress={() => void requestUnbind(item)}><Text style={styles.link}>解绑部门账号</Text></Pressable>}
        {feedbackId === item.id ? <View><TextInput accessibilityLabel="反馈内容" value={feedback} onChangeText={setFeedback} placeholder="反馈内容" multiline maxLength={4000} editable={!busy} style={styles.input} /><Pressable disabled={busy} onPress={() => void submitFeedback(item)}><Text style={styles.link}>提交反馈</Text></Pressable></View> : <Pressable disabled={busy} onPress={() => { setFeedbackId(item.id); setFeedback(''); }}><Text style={styles.link}>向管理员反馈</Text></Pressable>}
      </View>)}
    </View> : <View style={styles.empty}><Text style={styles.emptyTitle}>还没有部门账号</Text><Text style={styles.emptyHint}>添加部门账号，查看组织的安排与通知。</Text></View>}
  </View>;
}
const styles = StyleSheet.create({
  typeSelector: { flexDirection: 'row', padding: 4, borderRadius: 13, backgroundColor: '#eeeeec', marginBottom: 14, gap: 4 },
  typeOption: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 10 },
  typeOptionActive: { backgroundColor: '#ffffff' },
  typeText: { fontSize: 13, color: '#666666' },
  typeTextActive: { color: '#222222', fontWeight: '700' },
  link: { color: '#222222', marginBottom: 12 },
  section: { marginBottom: 20 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 9, marginHorizontal: 3 },
  heading: { fontSize: 13, fontWeight: '700', color: '#222222' },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 6, paddingHorizontal: 9 },
  addText: { fontSize: 13, fontWeight: '600', color: '#222222' },
  card: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e7e7e5', borderRadius: 16, padding: 15 },
  identity: { marginBottom: 14, borderBottomWidth: 1, borderBottomColor: '#e7e7e5' },
  pageSubtitle: { fontSize: 13, color: '#777777', marginBottom: 20 },
  formLabel: { fontSize: 13, fontWeight: '700', color: '#222222', marginBottom: 7 },
  formHint: { fontSize: 12, color: '#6b6b6b', textAlign: 'center', marginTop: 14 },
  title: { fontSize: 15, fontWeight: '600', color: '#222222', marginBottom: 7 },
  hint: { fontSize: 12, color: '#777777', lineHeight: 19, marginBottom: 8 },
  input: { minHeight: 49, backgroundColor: '#f7f7f6', borderRadius: 13, paddingHorizontal: 14, fontSize: 14, color: '#222222', marginBottom: 16 },
  button: { backgroundColor: '#222222', borderRadius: 15, height: 52, justifyContent: 'center', alignItems: 'center' },
  buttonText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  empty: { minHeight: 180, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  emptyTitle: { color: '#222222', fontSize: 22, fontWeight: '800', letterSpacing: 1, textAlign: 'center' },
  emptyHint: { color: '#777777', fontSize: 14, lineHeight: 22, marginTop: 12, textAlign: 'center' },
});
