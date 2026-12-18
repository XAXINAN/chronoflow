import { EmptyState } from '../../shared/components/EmptyState';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { styles } from '../../shared/styles/appStyles';
import type { OrganizationTodo } from './organizationCalendar';

type Props = {
  todos: OrganizationTodo[];
  ready: boolean;
  error: boolean;
  truncated: boolean;
  busy: boolean;
  focusedTodoId?: number | null;
  onToggle: (todo: OrganizationTodo, completed: boolean) => Promise<void>;
  onRefresh: () => void;
};

/**
 * 组织待办列表 —— 与个人待办完全分开渲染。
 *
 * 数据来自 `/me/organization-content`（组织内容），完成状态通过
 * `PUT /me/organization-content/{id}/completion` 写回，绝不调用个人待办接口，
 * 从而保持个人 / 组织数据边界。
 *
 * 外层（OrganizationPage）已经在可滚动容器里，这里只用 View，避免嵌套滚动。
 */
export function OrganizationTodos({ todos, ready, error, truncated, busy, focusedTodoId = null, onToggle, onRefresh }: Props) {
  if (error) {
    return <View>
      <View style={styles.profileCard}>
        <Pressable onPress={onRefresh} style={styles.profileAction} accessibilityRole="button">
          <Text style={styles.profileActionText}>加载失败，点击重试</Text>
        </Pressable>
      </View>
    </View>;
  }
  if (!ready) {
    return <View>
      <View style={local.empty}><Text style={local.emptyText}>加载中…</Text></View>
    </View>;
  }
  const active = todos.filter(todo => !todo.completed);
  const done = todos.filter(todo => todo.completed);
  const row = (todo: OrganizationTodo) => <View key={todo.id} style={[styles.todoRow, todo.id === focusedTodoId && { backgroundColor: '#fff8e1', borderRadius: 12 }]}>
    <Pressable
      onPress={() => { if (!busy) void onToggle(todo, !todo.completed); }}
      disabled={busy}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: todo.completed, disabled: busy }}
      accessibilityLabel={todo.completed ? `恢复组织待办：${todo.title}` : `完成组织待办：${todo.title}`}
      style={[styles.checkbox, styles.todoRowCheckbox, todo.completed && styles.checked]}
    >
      {todo.completed && <MaterialDesignIcons name="check" size={15} color="#ffffff" />}
    </Pressable>
    <View style={{ flex: 1 }}>
      <Text style={[styles.todoTitle, todo.completed && styles.todoDone]}>{todo.title}</Text>
      <Text style={styles.todoMeta}>{todo.organizationName}</Text>
      {!!todo.notes && <Text style={styles.todoMeta} numberOfLines={3}>{todo.notes}</Text>}
    </View>
  </View>;

  return <View style={local.page}>
    {todos.length === 0 && <EmptyState icon="clipboard-check-outline" label="暂无待办" />}
    {active.length > 0 && <>
      <View style={styles.listHeading}>
        <Text style={styles.listTitle}>进行中</Text>
        <Text style={styles.listCount}>{active.length}</Text>
      </View>
      <View style={local.card}>{active.map(row)}</View>
    </>}
    {done.length > 0 && <>
      <View style={[styles.listHeading, { marginTop: active.length > 0 ? 26 : 0 }]}>
        <Text style={styles.listTitle}>已完成</Text>
        <Text style={styles.listCount}>{done.length}</Text>
      </View>
      <View style={local.card}>{done.map(row)}</View>
    </>}
    {truncated && <Text style={styles.profileHint}>内容较多，当前只加载了近期可用的组织内容。</Text>}
  </View>;
}

const local = StyleSheet.create({ page: { paddingTop: 8, paddingBottom: 24 }, card: { backgroundColor: '#ffffff', borderRadius: 20, borderWidth: 1, borderColor: '#e5e5e5', paddingHorizontal: 15 }, empty: { backgroundColor: '#ffffff', borderRadius: 20, borderWidth: 1, borderColor: '#e5e5e5', minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 10 }, emptyText: { color: '#999999', fontSize: 14 } });
