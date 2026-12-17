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
    <Text style={styles.subtitle}>选择要在个人日历显示的组织日程。设置仅在本设备生效。</Text>
    {calendarTruncated && <Text style={styles.subtitle}>组织内容较多，当前只加载了近期日程。</Text>}
    <View style={styles.card}>
      {calendarError ? <Pressable onPress={() => void refreshCalendar()}><Text style={styles.hint}>加载失败，点击重试</Text></Pressable> : !calendarReady ? <Text style={styles.hint}>加载中…</Text> : organizations.length ? organizations.map(org => <Pressable key={org.id} onPress={() => void toggleScope(org.id)} disabled={scopeBusy} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: !hiddenOrganizations.includes(org.id), disabled: scopeBusy }}><View style={styles.scopeText}><Text style={styles.rowTitle}>{org.name}</Text>{!!org.code && <Text style={styles.entryHint}>组织 ID：{org.code}</Text>}</View><MaterialDesignIcons name={hiddenOrganizations.includes(org.id) ? 'checkbox-blank-outline' : 'checkbox-marked'} size={23} color="#222222" /></Pressable>) : <Text style={styles.hint}>添加部门账号后，可在这里选择显示范围。</Text>}
    </View>
  </View>;
  return <View style={styles.home}>
    <Text style={styles.heading}>组织设置</Text>
    <View style={styles.card}>
      <Pressable onPress={() => onOpenPage('todos')} style={styles.entry} accessibilityRole="button"><MaterialDesignIcons name="clipboard-check-outline" size={22} color="#555555" /><View style={styles.entryText}><Text style={styles.rowTitle}>组织待办</Text></View><Text style={styles.count}>{organizationTodos.todos.filter(todo => !todo.completed).length || ''}</Text><MaterialDesignIcons name="chevron-right" size={22} color="#aaaaaa" /></Pressable>
      <View style={styles.divider} />
      <Pressable onPress={() => onOpenPage('scope')} style={styles.entry} accessibilityRole="button"><MaterialDesignIcons name="calendar-check-outline" size={22} color="#555555" /><View style={styles.entryText}><Text style={styles.rowTitle}>日历可见范围</Text></View><MaterialDesignIcons name="chevron-right" size={22} color="#aaaaaa" /></Pressable>
      <View style={styles.divider} />
      <Pressable onPress={() => onOpenPage('accounts')} style={styles.entry} accessibilityRole="button"><MaterialDesignIcons name="account-group-outline" size={22} color="#555555" /><View style={styles.entryText}><Text style={styles.rowTitle}>身份管理</Text></View><MaterialDesignIcons name="chevron-right" size={22} color="#aaaaaa" /></Pressable>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  home: { marginTop: 24 }, heading: { color: '#222222', fontSize: 13, fontWeight: '700', marginHorizontal: 3, marginBottom: 9 },
  card: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#e7e7e5', borderRadius: 16, paddingHorizontal: 15 },
  entry: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12 }, entryText: { flex: 1 }, rowTitle: { color: '#222222', fontSize: 14, fontWeight: '600', flexShrink: 1 }, entryHint: { color: '#6b6b6b', fontSize: 12, marginTop: 5 }, divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#e7e7e5', marginLeft: 34 },
  subtitle: { fontSize: 13, color: '#777777', marginTop: 20, marginBottom: 20, lineHeight: 20 },
  count: { color: '#6b6b6b', fontSize: 12, fontWeight: '600', marginRight: 4 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, scopeText: { flex: 1 }, hint: { fontSize: 13, color: '#777777', lineHeight: 20, paddingVertical: 16 },
});
