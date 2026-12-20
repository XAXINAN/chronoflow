import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, TextInput } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { DialogApi } from '../../shared/components/AppDialog';
import type { PickedPlace } from '../../shared/components/MapPicker';
import type { AttachmentItem, TodoItem } from '../../shared/models/api';
import { api, ApiError } from '../../shared/services/api';
import { toLocalOffsetString } from '../calendar/schedule';
import { removeSystemCalendarTask, syncTaskToSystemCalendar } from '../calendar/systemCalendar';
import { mergeIfUnchanged, validRecognitionTime } from '../../shared/domain/recognitionDraft';
import type { RecognitionPrefill } from '../../shared/domain/recognitionDraft';
import { summarizeBulkComplete } from './bulkComplete';
import {
  ATTACHMENT_MAX_COUNT,
  attachmentDraftKey,
  attachmentIds,
  attachmentLimitMessage,
  createPendingAttachment,
  isPendingAttachment,
  remainingAttachmentSlots,
} from '../../shared/domain/attachments';
import type { DraftAttachment } from '../../shared/domain/attachments';
import type { PickedAttachment } from '../../shared/services/attachments';
import {
  attachmentErrorMessage,
  captureAttachmentPhoto,
  deleteUnboundAttachment,
  pickAttachmentDocuments,
  pickAttachmentImages,
  uploadPendingAttachments,
  uploadPickedAttachments,
} from '../../shared/services/attachments';

export function useTodoController(token: string | null, todos: TodoItem[], load: (token: string) => Promise<void>) {
  const Alert = useAppDialog();
  const [newTodo, setNewTodo] = useState('');
  const [todoComposerOpen, setTodoComposerOpen] = useState(false);
  const [todoKeyboardVisible, setTodoKeyboardVisible] = useState(false);
  const [todoAdding, setTodoAdding] = useState(false);
  const [todoComposerFocused, setTodoComposerFocused] = useState(false);
  const todoInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  // 待办可选的时间点与地图选点。
  const [todoDueAt, setTodoDueAt] = useState<Date | null>(null);
  const [todoPlace, setTodoPlace] = useState<PickedPlace | null>(null);
  const [todoDatePickerOpen, setTodoDatePickerOpen] = useState(false);
  const [todoDateDraft, setTodoDateDraft] = useState(new Date());
  const [todoMapOpen, setTodoMapOpen] = useState(false);
  // 附件草稿：新建或编辑待办时上传，保存时提交 ID。
  const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentProgress, setAttachmentProgress] = useState<string | null>(null);
  const attachmentBusyRef = useRef(false);
  const attachmentSession = useRef(0);
  // 正在编辑的待办；null 表示新建。
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);
  const todoComposerOpenRef = useRef(todoComposerOpen);
  todoComposerOpenRef.current = todoComposerOpen;
  const editingTodoRef = useRef(editingTodo);
  editingTodoRef.current = editingTodo;
  const draftSession = useRef(0);
  const draftBaseline = useRef<{ title: string; dueAt: Date | null } | null>(null);
  // 待办批量管理（长按进入）。
  const [todoBulkSelecting, setTodoBulkSelecting] = useState(false);
  const [selectedTodoIds, setSelectedTodoIds] = useState<Set<number>>(() => new Set());
  const [todoBulkDeleting, setTodoBulkDeleting] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTodoKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTodoKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!todoComposerOpen) {
      draftSession.current += 1;
      draftBaseline.current = null;
    }
  }, [todoComposerOpen]);

  type AttachmentSource = 'images' | 'camera' | 'documents';
  async function addAttachments(source: AttachmentSource) {
    if (!token || attachmentBusyRef.current) return;
    const session = attachmentSession.current;
    if (attachments.length >= ATTACHMENT_MAX_COUNT) {
      Alert.alert('附件数量已达上限', attachmentLimitMessage());
      return;
    }
    try {
      const remaining = remainingAttachmentSlots(attachments.length);
      let picked: Awaited<ReturnType<typeof pickAttachmentImages>>;
      if (source === 'images') picked = await pickAttachmentImages(remaining);
      else if (source === 'documents') picked = await pickAttachmentDocuments(remaining);
      else {
        const photo = await captureAttachmentPhoto();
        picked = photo ? [photo] : [];
      }
      if (!picked.length) return;
      attachmentBusyRef.current = true;
      setAttachmentBusy(true);
      setAttachmentProgress(`上传中 0/${picked.length}`);
      const result = await uploadPickedAttachments(token, picked,
        (current, total) => setAttachmentProgress(`上传中 ${current}/${total}`));
      if (session === attachmentSession.current) {
        setAttachments(current => [...current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
      }
      if (result.failures.length) {
        Alert.alert('部分附件上传失败', result.failures
          .map(item => `${item.name}：${item.message}`).join('\n'));
      }
    } catch (error) {
      Alert.alert('添加附件失败', attachmentErrorMessage(error));
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  async function addQuickAttachments(picked: PickedAttachment[]): Promise<{ picked: PickedAttachment; id: number }[]> {
    if (!token || attachmentBusyRef.current || !picked.length) return [];
    const session = attachmentSession.current;
    const selected = picked.slice(0, remainingAttachmentSlots(attachments.length));
    if (!selected.length) { Alert.alert('附件数量已达上限', attachmentLimitMessage()); return []; }
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    try {
      const accepted: { picked: PickedAttachment; id: number }[] = [];
      for (let i = 0; i < selected.length; i += 1) {
        setAttachmentProgress(`上传中 ${i + 1}/${selected.length}`);
        const result = await uploadPickedAttachments(token, [selected[i]]);
        if (session !== attachmentSession.current) {
          for (const item of result.added) void deleteUnboundAttachment(token, item.id);
          break;
        }
        setAttachments(current => [...current, ...result.added].slice(0, ATTACHMENT_MAX_COUNT));
        if (result.added.length) accepted.push({ picked: selected[i], id: result.added[0].id });
        if (result.failures.length) Alert.alert('附件上传失败', `${selected[i].name}：${result.failures[0].message}`);
      }
      return accepted;
    } finally {
      attachmentBusyRef.current = false;
      setAttachmentBusy(false);
      setAttachmentProgress(null);
    }
  }

  function removeAttachment(item: DraftAttachment) {
    setAttachments(current => current.filter(existing => attachmentDraftKey(existing) !== attachmentDraftKey(item)));
    if (isPendingAttachment(item)) return;
    const alreadySaved = (editingTodo?.attachments ?? []).some(existing => existing.id === item.id);
    if (token && !alreadySaved) void deleteUnboundAttachment(token, item.id);
  }

  async function addTodo() {
    if (!token || !newTodo.trim() || todoAdding) return;
    if (attachmentBusyRef.current) {
      Alert.alert('附件仍在上传', '请等待附件上传完成后再保存。');
      return;
    }
    const session = attachmentSession.current;
    setTodoAdding(true);
    try {
      const readyAttachments = await resolvePendingAttachments(session);
      if (!readyAttachments) return;
      const payload = {
        title: newTodo.trim(),
        // 与日程一致：发送带设备时区偏移的时间，服务端按 OffsetDateTime 解析。
        due_at: todoDueAt ? toLocalOffsetString(todoDueAt) : null,
        place_name: todoPlace?.name ?? null,
        latitude: todoPlace?.latitude ?? null,
        longitude: todoPlace?.longitude ?? null,
        attachment_ids: attachmentIds(readyAttachments),
      };
      let saved: TodoItem;
      try {
        if (editingTodo) saved = await api<TodoItem>(`/todos/${editingTodo.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) });
        else saved = await api<TodoItem>('/todos', token, { method: 'POST', body: JSON.stringify({ ...payload, completed: false }) });
      } catch (e) {
        Alert.alert(editingTodo ? '保存失败' : '添加失败', e instanceof Error ? e.message : '请稍后重试');
        return;
      }
      await syncTaskToSystemCalendar(saved);
      closeTodoComposer();
      try { await load(token); } catch { Alert.alert('待办已保存', '列表暂未刷新，请稍后重新打开应用查看。'); }
    } finally {
      setTodoAdding(false);
    }
  }

  function closeTodoComposer() {
    draftSession.current += 1;
    draftBaseline.current = null;
    todoComposerOpenRef.current = false;
    editingTodoRef.current = null;
    setTodoComposerOpen(false);
    setEditingTodo(null);
    setNewTodo('');
    setTodoDueAt(null);
    setTodoPlace(null);
    attachmentSession.current += 1;
    setAttachments([]);
    setAttachmentBusy(false);
    setAttachmentProgress(null);
    attachmentBusyRef.current = false;
    Keyboard.dismiss();
  }

  /** 从系统分享的截图直接新建待办：清空草稿并打开输入栏。 */
  function openNewTodoComposer() {
    draftSession.current += 1;
    draftBaseline.current = null;
    todoComposerOpenRef.current = true;
    editingTodoRef.current = null;
    setEditingTodo(null);
    setNewTodo('');
    setTodoDueAt(null);
    setTodoPlace(null);
    attachmentSession.current += 1;
    setAttachments([]);
    setAttachmentBusy(false);
    setAttachmentProgress(null);
    attachmentBusyRef.current = false;
    setTodoComposerOpen(true);
    return draftSession.current;
  }

  /** 打开新建待办并返回草稿会话号；异步识别只允许回填本次会话。 */
  function openDraftTodo(draft: RecognitionPrefill | null = null) {
    const session = openNewTodoComposer();
    draftBaseline.current = { title: '', dueAt: null };
    if (draft) applyDraftTodoRecognition(session, draft);
    return session;
  }

  /** 把识别结果安全预填到仍处于打开状态的新建待办；返回会话是否还有效。 */
  function applyDraftTodoRecognition(session: number, draft: RecognitionPrefill | null | undefined): boolean {
    if (session !== draftSession.current || !todoComposerOpenRef.current || editingTodoRef.current) return false;
    const baseline = draftBaseline.current;
    if (!baseline) return false;
    if (!draft) return true;
    const recognizedTitle = draft.title?.trim().slice(0, 300);
    if (recognizedTitle) setNewTodo(current => mergeIfUnchanged(current, baseline.title, recognizedTitle));
    const recognizedTime = validRecognitionTime(draft.time);
    if (recognizedTime) setTodoDueAt(current => current === baseline.dueAt ? new Date(recognizedTime) : current);
    return true;
  }

  /** 系统分享的截图先留在本地草稿，保存时再上传；断网也不会丢原图。 */
  function addSharedAttachment(picked: PickedAttachment) {
    const session = attachmentSession.current;
    const pending = createPendingAttachment(picked);
    setAttachments(current => session === attachmentSession.current && current.length < ATTACHMENT_MAX_COUNT
      ? [...current, pending].slice(0, ATTACHMENT_MAX_COUNT)
      : current);
  }

  /** 保存前补传本地附件；失败会保留原图并阻止关闭编辑页。 */
  async function resolvePendingAttachments(session: number): Promise<DraftAttachment[] | null> {
    if (!token || !attachments.some(isPendingAttachment)) return attachments;
    const pendingCount = attachments.filter(isPendingAttachment).length;
    attachmentBusyRef.current = true;
    setAttachmentBusy(true);
    setAttachmentProgress(`上传附件 0/${pendingCount}`);
    try {
      const result = await uploadPendingAttachments(token, attachments,
        (current, total) => setAttachmentProgress(`上传附件 ${current}/${total}`));
      if (session !== attachmentSession.current) return null;
      setAttachments(result.attachments);
      if (!result.complete) {
        Alert.alert('附件上传失败', `${result.failures
          .map(item => `${item.name}：${item.message}`).join('\n')}\n\n原图已保留为本地附件，请联网后重试保存。`);
        return null;
      }
      return result.attachments;
    } catch (error) {
      if (session === attachmentSession.current) Alert.alert('附件上传失败', `${attachmentErrorMessage(error)}\n\n原图已保留，请稍后重试保存。`);
      return null;
    } finally {
      attachmentBusyRef.current = false;
      if (session === attachmentSession.current) {
        setAttachmentBusy(false);
        setAttachmentProgress(null);
      }
    }
  }

  // 打开编辑：把现有待办内容回填到底部输入栏。
  function openTodoEditor(todo: TodoItem) {
    draftSession.current += 1;
    draftBaseline.current = null;
    todoComposerOpenRef.current = true;
    editingTodoRef.current = todo;
    setEditingTodo(todo);
    setNewTodo(todo.title);
    setTodoDueAt(todo.due_at ? new Date(todo.due_at) : null);
    setTodoPlace(todo.place_name != null && todo.latitude != null && todo.longitude != null
      ? { name: todo.place_name, latitude: todo.latitude, longitude: todo.longitude }
      : null);
    attachmentSession.current += 1;
    setAttachments(todo.attachments ?? []);
    setAttachmentBusy(false);
    setAttachmentProgress(null);
    attachmentBusyRef.current = false;
    setTodoComposerOpen(true);
  }
  async function toggleTodo(todo: TodoItem) {
    if (!token) return;
    const nextCompleted = !todo.completed;
    try { await api(`/todos/${todo.id}`, token, { method: 'PATCH', body: JSON.stringify({ completed: nextCompleted }) }); }
    catch (e) { Alert.alert('更新失败', e instanceof Error ? e.message : '请稍后重试'); return; }
    await syncTaskToSystemCalendar({ ...todo, completed: nextCompleted });
    try { await load(token); } catch { Alert.alert('待办已更新', '列表暂未刷新，请稍后重新打开应用查看。'); }
  }
  function deleteTodo(todo: TodoItem, dialogOverride?: DialogApi) {
    if (!token) return;
    const dialog = dialogOverride ?? Alert;
    dialog.alert('删除待办', `确定删除“${todo.title}”吗？`, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => {
        try { await api(`/todos/${todo.id}`, token, { method: 'DELETE' }); }
        catch (e) { dialog.alert('删除失败', e instanceof Error ? e.message : '请稍后重试'); return; }
        await removeSystemCalendarTask(todo.id);
        if (editingTodoRef.current?.id === todo.id) closeTodoComposer();
        try { await load(token); } catch { dialog.alert('待办已删除', '列表暂未刷新，请稍后重新打开应用查看。'); }
      })(); } },
    ]);
  }
  // ---- 待办批量管理 ----
  function startTodoSelection(todo: TodoItem) {
    if (todoBulkDeleting) return;
    setTodoBulkSelecting(true);
    setSelectedTodoIds(new Set([todo.id]));
  }
  function toggleTodoSelection(id: number) {
    if (todoBulkDeleting) return;
    setSelectedTodoIds(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function cancelTodoSelection() {
    if (todoBulkDeleting) return;
    setTodoBulkSelecting(false);
    setSelectedTodoIds(new Set());
  }
  function toggleAllTodos() {
    if (todoBulkDeleting) return;
    setSelectedTodoIds(current => current.size === todos.length ? new Set() : new Set(todos.map(todo => todo.id)));
  }
  function confirmBulkDeleteTodos() {
    if (!token || !selectedTodoIds.size || todoBulkDeleting) return;
    const ids = [...selectedTodoIds];
    Alert.alert('删除待办', '确定删除选中的待办吗？', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => {
        setTodoBulkDeleting(true);
        const failed: number[] = [];
        const deleted: number[] = [];
        for (let index = 0; index < ids.length; index += 4) {
          await Promise.all(ids.slice(index, index + 4).map(async id => {
            try { await api(`/todos/${id}`, token, { method: 'DELETE' }); deleted.push(id); }
            catch (error) { if (error instanceof ApiError && error.status === 404) deleted.push(id); else failed.push(id); }
          }));
        }
        for (const id of deleted) await removeSystemCalendarTask(id);
        try { await load(token); } catch { /* 列表刷新失败不阻断后续处理 */ }
        setSelectedTodoIds(new Set(failed));
        if (!failed.length) setTodoBulkSelecting(false);
        setTodoBulkDeleting(false);
        if (failed.length) Alert.alert('部分待办未能删除', `已删除 ${ids.length - failed.length} 条，${failed.length} 条未删除。请检查网络后重试。`);
      })(); } },
    ]);
  }
  function confirmBulkCompleteTodos() {
    if (!token || !selectedTodoIds.size || todoBulkDeleting) return;
    const ids = [...selectedTodoIds];
    Alert.alert('标记完成', '将选中的待办标记为已完成？', [
      { text: '取消', style: 'cancel' },
      { text: '确定', onPress: () => { void (async () => {
        setTodoBulkDeleting(true);
        const completed: number[] = [];
        const gone: number[] = [];
        const failed: number[] = [];
        for (let index = 0; index < ids.length; index += 4) {
          await Promise.all(ids.slice(index, index + 4).map(async id => {
            try { const updated = await api<TodoItem>(`/todos/${id}`, token, { method: 'PATCH', body: JSON.stringify({ completed: true }) }); await syncTaskToSystemCalendar(updated); completed.push(id); }
            catch (error) { if (error instanceof ApiError && error.status === 404) gone.push(id); else failed.push(id); }
          }));
        }
        for (const id of gone) await removeSystemCalendarTask(id);
        let refreshed = true;
        try { await load(token); } catch { refreshed = false; }
        const report = summarizeBulkComplete({ attempted: ids.length, completed, gone, failed, refreshed });
        setSelectedTodoIds(new Set(report.keepSelection ? failed : []));
        if (report.closeSelection) setTodoBulkSelecting(false);
        setTodoBulkDeleting(false);
        Alert.alert(report.title, report.message);
      })(); } },
    ]);
  }

  return { newTodo, setNewTodo, todoComposerOpen, setTodoComposerOpen, todoKeyboardVisible, todoAdding, todoComposerFocused, setTodoComposerFocused, todoInputRef, todoDueAt, setTodoDueAt, todoPlace, setTodoPlace, todoDatePickerOpen, setTodoDatePickerOpen, todoDateDraft, setTodoDateDraft, todoMapOpen, setTodoMapOpen, editingTodo, attachments, attachmentBusy, attachmentProgress, addAttachments, addQuickAttachments, addSharedAttachment, removeAttachment, todoBulkSelecting, setTodoBulkSelecting, selectedTodoIds, setSelectedTodoIds, todoBulkDeleting, addTodo, closeTodoComposer, openNewTodoComposer, openDraftTodo, applyDraftTodoRecognition, openTodoEditor, toggleTodo, deleteTodo, startTodoSelection, toggleTodoSelection, cancelTodoSelection, toggleAllTodos, confirmBulkDeleteTodos, confirmBulkCompleteTodos };
}
