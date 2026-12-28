import * as themeTokens from '../../shared/styles/theme';
import { iconMuted, surface } from '../../shared/styles/theme';
import { EmptyState } from '../../shared/components/EmptyState';
import React from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import type { GroupSummary, TodoItem } from '../../shared/models/api';
import { sortTodosForList, todoDueLabel } from './todo';
import { styles } from '../../shared/styles/appStyles';
import { SourceFilterTrigger } from '../groups/SourceFilterTrigger';
import { contentSourceIdentity, contentSourceLabel } from '../groups/groupIdentity';
import type { ContentSourceFilter } from '../groups/contentSource';
import { groupTodoDisplayKey } from '../groups/contentSource';

type Props = {
  todos: TodoItem[];
  groups: readonly GroupSummary[];
  sourceFilter: ContentSourceFilter;
  onOpenSourceFilter: () => void;
  refreshing: boolean;
  onRefresh: () => void;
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
 * 注意：整行、复选框、删除按钮三者是平级控件，不能互相嵌套。
 * React Native 的嵌套 Pressable 在命中测试与 z-index 上行为不可靠，
 * 历史上曾导致"点删除却打开了编辑器"。
 */
function TodoRow({ todo, completed, bulkSelecting, bulkDeleting, selected,
  startTodoSelection, toggleTodoSelection, openTodoEditor, toggleTodo, deleteTodo }: RowProps) {
  const groupTodo = todo.source === 'group';
  const completionLocked = groupTodo && !completed && todo.can_complete === false;
  const checkboxDisabled = bulkDeleting || completionLocked || (bulkSelecting && groupTodo);
  const checkboxChecked = !groupTodo && bulkSelecting ? selected : completed;
  const identity = contentSourceIdentity(todo.source, todo.group_id);
  const sourceLabel = groupTodo ? contentSourceLabel(todo.source, todo.group_name) : null;
  const dueLabel = todoDueLabel(todo);
  const hasTopLine = Boolean(dueLabel || sourceLabel);
  const attachmentCount = todo.attachments?.length ?? 0;
  const checkboxColor = bulkSelecting && !groupTodo ? themeTokens.inkStrong : identity.rail;

  function toggleCheckbox() {
    if (groupTodo) {
      if (!bulkSelecting && !completionLocked) toggleTodo(todo);
      return;
    }
    if (bulkSelecting) toggleTodoSelection(todo.id);
    else toggleTodo(todo);
  }

  return <View style={styles.todoRow}>
    <View style={[styles.todoRowRail, { backgroundColor: identity.rail }]} />
    <Pressable
      onPress={toggleCheckbox}
      disabled={checkboxDisabled}
      style={[
        styles.todoCheck,
        checkboxChecked && { borderColor: checkboxColor, backgroundColor: checkboxColor },
        checkboxDisabled && { opacity: 0.45 },
      ]}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: checkboxChecked, disabled: checkboxDisabled }}
      accessibilityLabel={completed ? `恢复待办：${todo.title}` : `完成待办：${todo.title}`}
    >
      {checkboxChecked && <MaterialDesignIcons name="check" size={15} color={surface} />}
    </Pressable>
    <Pressable
      onLongPress={groupTodo ? undefined : () => startTodoSelection(todo)}
      onPress={() => {
        if (groupTodo && bulkSelecting) return;
        if (!groupTodo && bulkSelecting) { toggleTodoSelection(todo.id); return; }
        openTodoEditor(todo);
      }}
      disabled={bulkDeleting || (groupTodo && bulkSelecting)}
      accessibilityRole={!groupTodo && bulkSelecting ? 'checkbox' : 'button'}
      accessibilityState={!groupTodo && bulkSelecting ? { checked: selected, disabled: bulkDeleting } : { disabled: bulkDeleting || (groupTodo && bulkSelecting) }}
      accessibilityLabel={!groupTodo && bulkSelecting ? `选择待办：${todo.title}` : `编辑待办：${todo.title}`}
      style={styles.todoCardBody}
    >
      {hasTopLine && <View style={styles.todoTopLine}>
        {dueLabel ? <Text style={[styles.todoDue, completed && styles.todoDueDone]}>{dueLabel}</Text> : null}
        {sourceLabel ? <Text numberOfLines={1} style={[styles.todoSource, { color: identity.text }, completed && styles.todoSourceDone]}>{sourceLabel}</Text> : null}
      </View>}
      <Text style={[styles.todoTitle, !hasTopLine && styles.todoTitleFirst, completed && styles.todoDone]}>{todo.title}</Text>
      {todo.place_name ? <Text style={styles.todoMeta}>{todo.place_name}</Text> : null}
      {attachmentCount > 0 && <Text style={styles.todoMeta} accessibilityLabel={`${attachmentCount} 个附件`}>
        <MaterialDesignIcons name="paperclip" size={12} color={themeTokens.textGray888} />{attachmentCount > 1 ? ` ${attachmentCount}` : ''}
      </Text>}
    </Pressable>
    {!bulkSelecting && !groupTodo && <Pressable
      onPress={() => deleteTodo(todo)}
      disabled={bulkDeleting}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={`删除待办：${todo.title}`}
      style={styles.todoRowAction}
    >
      <MaterialDesignIcons name="delete-outline" size={20} color={iconMuted} />
    </Pressable>}
    {!bulkSelecting && groupTodo && <View style={styles.todoRowAction}><MaterialDesignIcons name="chevron-right" size={20} color={iconMuted} /></View>}
  </View>;
}

export function TodoScreen({ todos, groups, sourceFilter, onOpenSourceFilter,
  todoBulkSelecting, todoBulkDeleting, selectedTodoIds, startTodoSelection,
  toggleTodoSelection, openTodoEditor, toggleTodo, deleteTodo, refreshing, onRefresh }: Props) {
  const active = sortTodosForList(todos.filter(todo => !todo.completed));
  const done = todos.filter(todo => todo.completed);
  const rowProps = { bulkSelecting: todoBulkSelecting, bulkDeleting: todoBulkDeleting,
    startTodoSelection, toggleTodoSelection, openTodoEditor, toggleTodo, deleteTodo };

  return <ScrollView contentContainerStyle={[styles.content, styles.todoContent]} alwaysBounceVertical refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeTokens.inkStrong} colors={[themeTokens.inkStrong]} />}>
    {groups.length > 0 && <View style={styles.sourceTriggerRow}><SourceFilterTrigger groups={groups} value={sourceFilter} onPress={onOpenSourceFilter} /></View>}
    {todos.length === 0 ? <EmptyState icon="clipboard-check-outline" label="暂无待办" /> : null}
    {active.length > 0 && <>
      <View style={styles.listHeading}>
        <Text style={styles.listTitle}>进行中</Text>
        <Text style={styles.listCount}>{active.length}</Text>
      </View>
      {active.map(todo => <TodoRow
        key={groupTodoDisplayKey(todo)}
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
        key={groupTodoDisplayKey(todo)}
        todo={todo}
        completed
        selected={selectedTodoIds.has(todo.id)}
        {...rowProps}
      />)}
    </>}
  </ScrollView>;
}
