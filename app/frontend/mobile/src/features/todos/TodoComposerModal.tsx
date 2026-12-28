import * as themeTokens from '../../shared/styles/theme';
import { danger, iconMuted } from '../../shared/styles/theme';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StatusBar as NativeStatusBar, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { AppDialogProvider, useAppDialog } from '../../shared/components/AppDialog';
import { AttachmentField } from '../../shared/components/AttachmentField';
import { DateTimePickerSheet } from '../../shared/components/DateTimePickerSheet';
import { KeyboardAwareScrollView } from '../../shared/components/KeyboardAwareScrollView';
import MapPicker from '../../shared/components/MapPicker';
import type { MapEntry } from '../../shared/domain/mapConsent';
import { quickEntryDate } from '../../shared/domain/quickEntry';
import { TODO_TITLE_MAX_LENGTH } from '../../shared/domain/limits';
import { formatChineseDate } from '../../shared/domain/schedule';
import { styles } from '../../shared/styles/appStyles';
import { ink } from '../../shared/styles/theme';
import type { SystemCalendarController } from '../calendar/useSystemCalendar';
import { QuickEntry } from '../quickEntry/QuickEntry';
import { todoImportHasChanges } from '../calendar/calendarImportDraft';
import type { useTodoController } from './useTodoController';

function MapGlyph() {
  return <MaterialDesignIcons name="map-search-outline" size={26} color={themeTokens.textDarkMutedAlt} />;
}

function DeleteGlyph({ color = danger }: { color?: string }) {
  return <MaterialDesignIcons name="delete-outline" size={23} color={color} />;
}

type Props = {
  controller: ReturnType<typeof useTodoController>;
  token: string | null;
  requestMap: (entry: MapEntry) => Promise<void>;
  systemCalendar: SystemCalendarController;
};

/** 待办新建/编辑弹窗；状态与请求全部来自 useTodoController。 */
export function TodoComposerModal(props: Props) {
  return <AppDialogProvider><TodoComposerContent {...props} /></AppDialogProvider>;
}

function TodoComposerContent({ controller, token, requestMap, systemCalendar }: Props) {
  const Alert = useAppDialog();
  const insets = useSafeAreaInsets();
  const [todoPickerStep, setTodoPickerStep] = useState<'date' | 'time'>('date');
  const { newTodo, setNewTodo, todoComposerOpen, setTodoComposerOpen, todoKeyboardVisible, todoAdding, todoComposerFocused, setTodoComposerFocused, todoInputRef, todoDueAt, setTodoDueAt, todoPlace, setTodoPlace, todoDatePickerOpen, setTodoDatePickerOpen, todoDateDraft, setTodoDateDraft, todoMapOpen, setTodoMapOpen, editingTodo, attachments: todoAttachments, attachmentBusy: todoAttachmentBusy, attachmentProgress: todoAttachmentProgress, addAttachments: addTodoAttachments, addQuickAttachments: addTodoQuickAttachments, addSharedAttachment: addTodoSharedAttachment, removeAttachment: removeTodoAttachment, todoBulkSelecting, setTodoBulkSelecting, selectedTodoIds, setSelectedTodoIds, todoBulkDeleting, addTodo, closeTodoComposer, openNewTodoComposer, openDraftTodo, applyDraftTodoRecognition, openTodoEditor, toggleTodo, deleteTodo, startTodoSelection, toggleTodoSelection, cancelTodoSelection, toggleAllTodos, confirmBulkDeleteTodos, confirmBulkCompleteTodos } = controller;
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 0 : 0);
  return <>
    <Modal visible={todoComposerOpen} animationType="none" onRequestClose={closeTodoComposer}>
      <View style={[styles.safe, { paddingTop: topInset, paddingBottom: insets.bottom }]}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.formHeader}><Pressable disabled={todoAdding || todoAttachmentBusy} onPress={closeTodoComposer}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>{editingTodo ? '编辑待办' : '新建待办'}</Text><Pressable onPress={addTodo} disabled={todoAdding || !newTodo.trim()} accessibilityRole="button" accessibilityLabel="保存待办"><Text style={[styles.saveText, (todoAdding || !newTodo.trim()) && { opacity: 0.4 }]}>{todoAdding ? '保存中…' : '保存'}</Text></Pressable></View>
          <KeyboardAwareScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            {todoComposerOpen && <QuickEntry token={token} kind="todo" attachments={todoAttachments} busy={todoAttachmentBusy} onAdd={addTodoQuickAttachments} onRemove={removeTodoAttachment} onApply={draft => {
              if (draft.title) setNewTodo(draft.title);
              const due = quickEntryDate(draft.time, todoDueAt ?? new Date());
              if (due) setTodoDueAt(due);
            }} />}
            <Text style={styles.formLabel}>待办名称 <Text style={{ color: themeTokens.dangerBright }}>*</Text></Text><TextInput ref={todoInputRef} value={newTodo} onChangeText={setNewTodo} placeholder="待办名称" style={styles.formInput} multiline maxLength={TODO_TITLE_MAX_LENGTH} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={styles.formLabel}>日期和时间</Text>{todoDueAt && <Pressable onPress={() => setTodoDueAt(null)} accessibilityRole="button" accessibilityLabel="清除待办时间"><Text style={styles.helper}>清除</Text></Pressable>}</View>
            <View style={styles.dateTimeRow}><Pressable style={styles.dateTimeButton} onPress={() => { setTodoDateDraft(todoDueAt ?? new Date()); setTodoPickerStep('date'); setTodoDatePickerOpen(true); todoInputRef.current?.blur(); }} accessibilityRole="button" accessibilityLabel="选择待办日期"><Text style={styles.dateTimeCaption}>日期</Text><Text style={styles.dateTimeValue}>{todoDueAt ? formatChineseDate(todoDueAt) : '选择日期'}</Text></Pressable><Pressable style={styles.dateTimeButton} onPress={() => { setTodoDateDraft(todoDueAt ?? new Date()); setTodoPickerStep('time'); setTodoDatePickerOpen(true); todoInputRef.current?.blur(); }} accessibilityRole="button" accessibilityLabel="选择待办时间"><Text style={styles.dateTimeCaption}>时间</Text><Text style={styles.dateTimeValue}>{todoDueAt ? `${String(todoDueAt.getHours()).padStart(2, '0')}:${String(todoDueAt.getMinutes()).padStart(2, '0')}` : '选择时间'}</Text></Pressable></View>
            <Text style={styles.formLabel}>地点</Text><View style={{ flexDirection: 'row', alignItems: 'center' }}><Pressable onPress={() => { todoInputRef.current?.blur(); void requestMap('todo-picker'); }} style={[styles.formInput, { flex: 1, justifyContent: 'center' }]} accessibilityRole="button" accessibilityLabel="选择待办地点"><Text style={{ color: todoPlace ? ink : themeTokens.textLabelMuted }}>{todoPlace?.name || '选择地点'}</Text></Pressable><Pressable onPress={() => { todoInputRef.current?.blur(); void requestMap('todo-picker'); }} style={{ paddingHorizontal: 15, paddingVertical: 10 }} accessibilityRole="button" accessibilityLabel="打开地图选点"><MapGlyph /></Pressable></View>
            {todoPlace && <Pressable onPress={() => setTodoPlace(null)} accessibilityRole="button"><Text style={styles.helper}>清除地点</Text></Pressable>}
            <AttachmentField token={token} attachments={todoAttachments} busy={todoAttachmentBusy} progress={todoAttachmentProgress} onAdd={source => void addTodoAttachments(source)} onRemove={removeTodoAttachment} />
          </KeyboardAwareScrollView>
          {editingTodo && <View style={styles.bottomNav}><Pressable disabled={todoAdding || systemCalendar.busy} onPress={() => { const dialog = Alert; if (todoImportHasChanges(editingTodo, { title: newTodo, dueAt: todoDueAt, place: todoPlace })) { dialog.alert('请先保存修改'); return; } void systemCalendar.addSelected([], [editingTodo], dialog); }} accessibilityRole="button" accessibilityLabel="导入系统日历" style={styles.navItem}><MaterialDesignIcons name="calendar-import" size={23} color={iconMuted} /><Text style={styles.navText}>导入日历</Text></Pressable><Pressable onPress={() => deleteTodo(editingTodo, Alert)} accessibilityRole="button" accessibilityLabel="删除待办" style={styles.navItem}><DeleteGlyph /><Text style={[styles.navText, { color: danger }]}>删除</Text></Pressable></View>}
        </KeyboardAvoidingView>
      </View>
    </Modal>
    <DateTimePickerSheet
      title={todoPickerStep === 'date' ? '选择日期' : '选择时间'}
      target={todoDatePickerOpen ? (todoPickerStep === 'date' ? 'startDate' : 'startTime') : null}
      value={todoDateDraft}
      onChange={setTodoDateDraft}
      onCancel={() => setTodoDatePickerOpen(false)}
      onConfirm={() => { if (todoPickerStep === 'date') { setTodoPickerStep('time'); return; } setTodoDueAt(todoDateDraft); setTodoDatePickerOpen(false); setTimeout(() => todoInputRef.current?.focus(), 80); }}
    />
    {todoMapOpen && <MapPicker visible onClose={() => { setTodoMapOpen(false); setTimeout(() => todoInputRef.current?.focus(), 80); }} onPick={value => setTodoPlace(value)} />}
  </>;
}
