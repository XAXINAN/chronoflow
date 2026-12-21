import * as themeTokens from '../../shared/styles/theme';
import { iconMuted, surface } from '../../shared/styles/theme';
import { EmptyState } from '../../shared/components/EmptyState';
import React from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { TodoItem } from '../../shared/models/api';
import { todoMetaLines } from './todo';
import { styles } from '../../shared/styles/appStyles';

type Props = {
  todos: TodoItem[];
  refreshing: boolean; onRefresh: () => void;
  todoBulkSelecting: boolean;
  todoBulkDeleting: boolean;
  selectedTodoIds: Set<number>;
  startTodoSelection: (todo: TodoItem) => void;
  toggleTodoSelection: (id: number) => void;
  openTodoEditor: (todo: TodoItem) => void;
  toggleTodo: (todo: TodoItem) => void;
  deleteTodo: (todo: TodoItem) => void;
};

type RowProps = {
  todo: TodoItem;
  completed: boolean;
  bulkSelecting: boolean;
  bulkDeleting: boolean;
  selected: boolean;
  startTodoSelection: (todo: TodoItem) => void;
  toggleTodoSelection: (id: number) => void;
  openTodoEditor: (todo: TodoItem) => void;
  toggleTodo: (todo: TodoItem) => void;
  deleteTodo: (todo: TodoItem) => void;
};

/**
 * 待办行。
 *
 * 注意：整行、复选框、删除按钮三者是**平级**控件，不能互相嵌套。
 * React Native 的嵌套 Pressable 在命中测试与 z-index 上行为不可靠，
 * 历史上曾导致"点删除却打开了编辑器"。
 */
function TodoRow({ todo, completed, bulkSelecting, bulkDeleting, selected,
  startTodoSelection, toggleTodoSelection, openTodoEditor, toggleTodo, deleteTodo }: RowProps) {
  const checkboxChecked = bulkSelecting ? selected : completed;
  return <View style={styles.todoRow}>
    <Pressable
      onPress={() => (bulkSelecting ? toggleTodoSelection(todo.id) : toggleTodo(todo))}
      disabled={bulkDeleting}
      style={[styles.checkbox, styles.todoRowCheckbox, checkboxChecked && styles.checked]}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: checkboxChecked, disabled: bulkDeleting }}
      accessibilityLabel={completed ? `恢复待办：${todo.title}` : `完成待办：${todo.title}`}
    >
      {checkboxChecked && <MaterialDesignIcons name="check" size={15} color={surface} />}
    </Pressable>
    <Pressable
      onLongPress={() => startTodoSelection(todo)}
      onPress={() => (bulkSelecting ? toggleTodoSelection(todo.id) : openTodoEditor(todo))}
      disabled={bulkDeleting}
      accessibilityRole={bulkSelecting ? 'checkbox' : 'button'}
      accessibilityState={bulkSelecting ? { checked: selected, disabled: bulkDeleting } : { disabled: bulkDeleting }}
      accessibilityLabel={bulkSelecting ? `选择待办：${todo.title}` : `编辑待办：${todo.title}`}
      style={{ flex: 1 }}
    >
      <Text style={[styles.todoTitle, completed && styles.todoDone]}>{todo.title}</Text>
      {todoMetaLines(todo).map((line, index) => <Text key={index} style={styles.todoMeta}>{line}</Text>)}
      {(todo.attachments?.length ?? 0) > 0 && <Text style={styles.todoMeta}>
        <MaterialDesignIcons name="paperclip" size={12} color={themeTokens.textGray888} />  {todo.attachments?.length} 个附件
      </Text>}
    </Pressable>
    {!bulkSelecting && <Pressable
      onPress={() => deleteTodo(todo)}
      disabled={bulkDeleting}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={`删除待办：${todo.title}`}
      style={styles.todoRowAction}
    >
      <MaterialDesignIcons name="delete-outline" size={20} color={iconMuted} />
    </Pressable>}
  </View>;
}

export function TodoScreen({ todos, todoBulkSelecting, todoBulkDeleting, selectedTodoIds,
  startTodoSelection, toggleTodoSelection, openTodoEditor, toggleTodo, deleteTodo, refreshing, onRefresh }: Props) {
  const active = todos.filter(todo => !todo.completed);
  const done = todos.filter(todo => todo.completed);
  const rowProps = { bulkSelecting: todoBulkSelecting, bulkDeleting: todoBulkDeleting,
    startTodoSelection, toggleTodoSelection, openTodoEditor, toggleTodo, deleteTodo };

  return <ScrollView contentContainerStyle={[styles.content, styles.todoContent]} alwaysBounceVertical refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeTokens.inkStrong} colors={[themeTokens.inkStrong]} />}>
    {todos.length === 0 ? <EmptyState icon="clipboard-check-outline" label="暂无待办" /> : null}
    {active.length > 0 && <>
      <View style={styles.listHeading}>
        <Text style={styles.listTitle}>进行中</Text>
        <Text style={styles.listCount}>{active.length}</Text>
      </View>
      {active.map(todo => <TodoRow
        key={todo.id}
        todo={todo}
        completed={false}
        selected={selectedTodoIds.has(todo.id)}
        {...rowProps}
      />)}
    </>}
    {done.length > 0 && <>
      <View style={[styles.listHeading, { marginTop: active.length > 0 ? 26 : 0 }]}>
        <Text style={styles.listTitle}>已完成</Text>
        <Text style={styles.listCount}>{done.length}</Text>
      </View>
      {done.map(todo => <TodoRow
        key={todo.id}
        todo={todo}
        completed
        selected={selectedTodoIds.has(todo.id)}
        {...rowProps}
      />)}
    </>}
  </ScrollView>;
}
