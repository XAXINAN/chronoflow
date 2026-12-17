import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import { DepartmentAccounts } from '../tenants/DepartmentAccounts';
import { OrganizationTodos } from './OrganizationTodos';
import type { CalendarOrganization, OrganizationTodo } from './organizationCalendar';
import type { OrganizationSubpage } from '../../app/navigation';

type Props = {
  token: string;
  page: OrganizationSubpage | null;
  onOpenPage: (page: OrganizationSubpage) => void;
  onBack: () => void;
  organizations: CalendarOrganization[];
  hiddenOrganizations: number[];
  onToggleOrganization: (id: number) => Promise<void>;
  refreshCalendar: () => Promise<void>;
  calendarError: boolean;
  calendarReady: boolean;
  calendarTruncated: boolean;
  organizationTodos: { todos: OrganizationTodo[]; ready: boolean; error: boolean; truncated: boolean; busy: boolean };
  focusedTodoId?: number | null;
  onToggleOrganizationTodo: (todo: OrganizationTodo, completed: boolean) => Promise<void>;
};

export function OrganizationPage({ token, page, onOpenPage, onBack, organizations, hiddenOrganizations, onToggleOrganization, refreshCalendar, calendarError, calendarReady, calendarTruncated, organizationTodos, focusedTodoId = null, onToggleOrganizationTodo }: Props) {
  const dialog = useAppDialog();
  const [scopeBusy, setScopeBusy] = useState(false);
  const [claimType, setClaimType] = useState<'department' | 'tenant'>('department');
  const scopeSaving = useRef(false);
  async function toggleScope(id: number) {
    if (scopeSaving.current) return;
    scopeSaving.current = true;
    setScopeBusy(true);
    try { await onToggleOrganization(id); }
    catch { dialog.alert('保存失败', '无法保存日历显示设置，请重试。'); }
    finally { scopeSaving.current = false; setScopeBusy(false); }
  }
  if (page === 'claim') return <DepartmentAccounts token={token} claimMode initialClaimType={claimType} onChanged={() => { onBack(); void refreshCalendar(); }} />;
  if (page === 'accounts') return <DepartmentAccounts token={token} onOpenClaim={type => { setClaimType(type); onOpenPage('claim'); }} onChanged={() => void refreshCalendar()} />;
  if (page === 'todos') return <OrganizationTodos
    todos={organizationTodos.todos}
    ready={organizationTodos.ready}
    error={organizationTodos.error}
    truncated={organizationTodos.truncated}
    busy={organizationTodos.busy}
    focusedTodoId={focusedTodoId}
    onToggle={onToggleOrganizationTodo}
    onRefresh={refreshCalendar}
  />;
  if (page === 'scope') return <View>
    <Text style={styles.subtitle}>选择在个人日历显示的组织 · 仅本设备生效</Text>
    {calendarTruncated && <Text style={styles.subtitle}>组织内容较多，当前只加载了近期日程。</Text>}
    <View style={styles.card}>
      {calendarError ? <Pressable onPress={() => void refreshCalendar()}><Text style={styles.hint}>加载失败，点击重试</Text></Pressable> : !calendarReady ? <Text style={styles.hint}>加载中…</Text> : organizations.length ? organizations.map(org => <Pressable key={org.id} onPress={() => void toggleScope(org.id)} disabled={scopeBusy} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: !hiddenOrganizations.includes(org.id), disabled: scopeBusy }}><View style={styles.scopeText}><Text style={styles.rowTitle}>{org.name}</Text>{!!org.code && <Text style={styles.entryHint}>组织 ID：{org.code}</Text>}</View><MaterialDesignIcons name={hiddenOrganizations.includes(org.id) ? 'checkbox-blank-outline' : 'checkbox-marked'} size={23} color="#282828" /></Pressable>) : <Text style={styles.hint}>暂无组织</Text>}
    </View>
  </View>;
  const pending = organizationTodos.todos.filter(todo => !todo.completed).length;
  const visibleCount = organizations.filter(org => !hiddenOrganizations.includes(org.id)).length;
  return <View style={styles.home}>
    <View style={styles.intro}>
      <View><Text style={styles.eyebrow}>共同的安排</Text><Text style={styles.heading}>组织</Text></View>
      <View style={styles.introIcon}><MaterialDesignIcons name="account-group-outline" size={23} color="#282828" /></View>
    </View>
    <Pressable onPress={() => onOpenPage('todos')} style={({ pressed }) => [styles.feature, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="组织待办">
      <View style={styles.featureTop}><View style={styles.featureIcon}><MaterialDesignIcons name="clipboard-check-outline" size={22} color="#f5f5f5" /></View><MaterialDesignIcons name="arrow-top-right" size={21} color="#d5d5d5" /></View>
      <View style={styles.featureBottom}><View style={styles.featureCopy}><Text style={styles.featureLabel}>组织待办</Text><Text style={styles.featureDetail}>{organizationTodos.error ? '加载失败' : organizationTodos.ready ? (organizationTodos.truncated ? '待完成 · 部分内容' : '待完成') : '加载中'}</Text></View>{organizationTodos.ready && !organizationTodos.error && <Text style={styles.featureNumber}>{pending}</Text>}</View>
    </Pressable>
    <View style={styles.tiles}>
      <Pressable onPress={() => onOpenPage('scope')} style={({ pressed }) => [styles.tile, styles.scopeTile, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="日历可见范围">
        <View style={styles.tileTop}><View style={[styles.tileIcon, styles.scopeIcon]}><MaterialDesignIcons name="calendar-check-outline" size={21} color="#555555" /></View><MaterialDesignIcons name="arrow-top-right" size={19} color="#8c8c8c" /></View>
        <Text style={styles.tileTitle}>日历范围</Text><Text style={styles.tileDetail}>{calendarError ? '加载失败' : !calendarReady ? '加载中' : `显示 ${visibleCount} 个组织`}</Text>
      </Pressable>
      <Pressable onPress={() => onOpenPage('accounts')} style={({ pressed }) => [styles.tile, styles.accountTile, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="身份管理">
        <View style={styles.tileTop}><View style={[styles.tileIcon, styles.accountIcon]}><MaterialDesignIcons name="account-key-outline" size={21} color="#595959" /></View><MaterialDesignIcons name="arrow-top-right" size={19} color="#969696" /></View>
        <Text style={styles.tileTitle}>身份管理</Text><Text style={styles.tileDetail}>管理组织身份</Text>
      </Pressable>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  home: { marginTop: 12, paddingBottom: 24 },
  intro: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 22, paddingHorizontal: 2 }, eyebrow: { color: '#808080', fontSize: 12, fontWeight: '600', marginBottom: 7, letterSpacing: 1 }, heading: { color: '#222222', fontSize: 30, fontWeight: '700', letterSpacing: 1 }, introIcon: { width: 44, height: 44, borderRadius: 16, backgroundColor: '#eeeeee', alignItems: 'center', justifyContent: 'center' },
  feature: { minHeight: 180, padding: 20, borderRadius: 24, backgroundColor: '#282828', justifyContent: 'space-between' }, featureTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, featureIcon: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#505050', alignItems: 'center', justifyContent: 'center' }, featureBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 24 }, featureCopy: { flex: 1 }, featureLabel: { color: '#fff', fontSize: 20, fontWeight: '700' }, featureDetail: { color: '#d4d4d4', fontSize: 12, marginTop: 7 }, featureNumber: { color: '#f7f7f7', fontSize: 42, lineHeight: 48, fontWeight: '600' },
  tiles: { flexDirection: 'row', gap: 12, marginTop: 12 }, tile: { flex: 1, minHeight: 156, borderRadius: 22, padding: 17, justifyContent: 'space-between' }, scopeTile: { backgroundColor: '#eeeeee' }, accountTile: { backgroundColor: '#f4f4f4' }, tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 25 }, tileIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }, scopeIcon: { backgroundColor: '#e0e0e0' }, accountIcon: { backgroundColor: '#e4e4e4' }, tileTitle: { color: '#242424', fontSize: 15, fontWeight: '700' }, tileDetail: { color: '#777777', fontSize: 11, marginTop: 6 }, pressed: { opacity: 0.78 },
  card: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e5e5e5', borderRadius: 20, paddingHorizontal: 15 },
  rowTitle: { color: '#262626', fontSize: 14, fontWeight: '600', flexShrink: 1 }, entryHint: { color: '#787878', fontSize: 12, marginTop: 5 },
  subtitle: { fontSize: 13, color: '#777777', marginTop: 20, marginBottom: 20, lineHeight: 20 }, row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, scopeText: { flex: 1 }, hint: { fontSize: 13, color: '#777777', lineHeight: 20, paddingVertical: 16 },
});
