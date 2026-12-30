import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import { AttachmentImageViewer } from '../../shared/components/AttachmentImageViewer';
import type {
  AttachmentItem,
  GroupEventItem,
  GroupEventReadStatus,
  GroupMember,
  GroupSummary,
  GroupTodoItem,
  GroupTodoMemberState,
  GroupTodoProgress,
} from '../../shared/models/api';
import { openAttachmentDocument, refreshAttachmentUrl } from '../../shared/services/attachments';
import { dateFromKey, formatChineseDate } from '../../shared/domain/schedule';
import { iconMuted, inkStrong, surface } from '../../shared/styles/theme';
import { groupEventTime, groupMemberAudienceLabel, groupTodoDueLabel, shortDateTime } from './groupFormat';
import { GroupModalSafeArea } from './GroupModalSafeArea';
import { GroupScreenModal } from './GroupScreenModal';
import type { GroupScreenModalHandle } from './GroupScreenModal';
import { groupStyles as gs } from './groupStyles';
import type { GroupsController } from './useGroupsController';

type Target =
  | { kind: 'event'; item: GroupEventItem }
  | { kind: 'todo'; item: GroupTodoItem };

type Props = {
  token: string | null;
  currentUserId: number | null;
  group: GroupSummary | null;
  target: Target | null;
  members: GroupMember[];
  controller: GroupsController;
  onClose: () => void;
  onEditEvent: (item: GroupEventItem) => void;
  onEditTodo: (item: GroupTodoItem) => void;
};

type PromptState = { kind: 'feedback' | 'return'; member: GroupTodoMemberState; initial: string };

function memberStateSuffix(status: GroupTodoMemberState['member_status']) {
  if (status === 'left') return ' · 已退群';
  if (status === 'removed') return ' · 已移出';
  return '';
}

function isActiveMember(status: GroupTodoMemberState['member_status']) {
  return status === 'active';
}

function DetailRow({ icon, label, value }: { icon: React.ComponentProps<typeof MaterialDesignIcons>['name']; label: string; value: string }) {
  return <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
    <MaterialDesignIcons name={icon} size={18} color={iconMuted} style={{ marginTop: 1 }} />
    <View style={{ flex: 1 }}>
      <Text style={{ color: '#777777', fontSize: 11 }}>{label}</Text>
      <Text style={{ color: '#242424', fontSize: 14, lineHeight: 20, marginTop: 2 }}>{value}</Text>
    </View>
  </View>;
}

function AttachmentRows({ token, attachments }: { token: string | null; attachments: AttachmentItem[] }) {
  const Alert = useAppDialog();
  const [preview, setPreview] = useState<{ item: AttachmentItem; url: string } | null>(null);
  const previewRefreshedRef = useRef(false);
  if (!attachments.length) return null;
  async function open(item: AttachmentItem) {
    if (!token) return;
    if (item.image) {
      try {
        let url: string | null = null;
        try { url = await refreshAttachmentUrl(token, item.id); }
        catch { url = item.url; }
        if (!url) throw new Error('图片地址暂时不可用，请稍后重试。');
        previewRefreshedRef.current = false;
        setPreview({ item, url });
      } catch (error) {
        Alert.alert('无法打开附件', error instanceof Error ? error.message : '请稍后重试');
      }
      return;
    }
    try { await openAttachmentDocument(token, item); }
    catch (error) { Alert.alert('无法打开附件', error instanceof Error ? error.message : '请稍后重试'); }
  }
  async function refreshPreviewUrl() {
    if (!token || !preview || previewRefreshedRef.current) return;
    previewRefreshedRef.current = true;
    try {
      setPreview({ item: preview.item, url: await refreshAttachmentUrl(token, preview.item.id) });
    } catch {
      Alert.alert('图片地址暂时不可用', '请稍后重试');
    }
  }
  return <View style={{ marginTop: 14 }}>
    <Text style={{ color: '#242424', fontSize: 13, fontWeight: '700', marginBottom: 6 }}>附件</Text>
    {attachments.map(item => <Pressable key={item.id} onPress={() => void open(item)} style={{ minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#e5e5e5' }} accessibilityRole="button">
      <MaterialDesignIcons name={item.image ? 'image-outline' : 'paperclip'} size={17} color={iconMuted} />
      <Text style={{ flex: 1, color: '#242424', fontSize: 13 }} numberOfLines={1}>{item.file_name}</Text>
      <MaterialDesignIcons name="chevron-right" size={18} color={iconMuted} />
    </Pressable>)}
    <AttachmentImageViewer
      visible={preview != null}
      uri={preview?.url ?? null}
      fileName={preview?.item.file_name ?? ''}
      mimeType={preview?.item.content_type ?? 'image/jpeg'}
      token={token}
      attachmentId={preview?.item.id}
      onClose={() => setPreview(null)}
      onImageError={() => void refreshPreviewUrl()}
    />
  </View>;
}

export function GroupItemDetailModal({ token, currentUserId, group, target, members, controller, onClose, onEditEvent, onEditTodo }: Props) {
  const Alert = useAppDialog();
  const [readStatus, setReadStatus] = useState<GroupEventReadStatus | null>(null);
  const [progress, setProgress] = useState<GroupTodoProgress | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [promptText, setPromptText] = useState('');
  const markedRef = useRef<string | null>(null);
  const markingRef = useRef<string | null>(null);
  const modalRef = useRef<GroupScreenModalHandle>(null);
  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  const event = target?.kind === 'event' ? target.item : null;
  const todo = target?.kind === 'todo' ? target.item : null;
  const eventPublisher = event?.publisher_id != null && currentUserId != null && event.publisher_id === currentUserId;
  const todoPublisher = todo?.publisher_id != null && currentUserId != null && todo.publisher_id === currentUserId;
  const itemKey = event ? `event:${event.id}:${event.occurrence_date}` : todo ? `todo:${todo.id}` : null;

  const recipientMembers = useMemo(() => {
    if (!progress) return [];
    const byId = new Map(members.map(member => [member.user_id, member]));
    return progress.members.map(member => ({
      ...member,
      role: byId.get(member.user_id)?.role,
      chronoflow_number: member.chronoflow_number ?? byId.get(member.user_id)?.chronoflow_number ?? null,
    }));
  }, [members, progress]);

  useEffect(() => {
    if (!group || !itemKey || markedRef.current === itemKey || markingRef.current === itemKey) return;
    if (event && !eventPublisher && event.in_audience && !event.my_read) {
      markingRef.current = itemKey;
      void controllerRef.current.markEventRead(group.id, event.id, event.occurrence_date)
        .then(() => { markedRef.current = itemKey; })
        .catch(() => undefined)
        .finally(() => { if (markingRef.current === itemKey) markingRef.current = null; });
    } else if (todo && !todoPublisher && todo.in_audience && !todo.my_read) {
      markingRef.current = itemKey;
      void controllerRef.current.markTodoRead(group.id, todo.id)
        .then(() => { markedRef.current = itemKey; })
        .catch(() => undefined)
        .finally(() => { if (markingRef.current === itemKey) markingRef.current = null; });
    }
  }, [event?.id, event?.in_audience, event?.my_read, event?.occurrence_date, eventPublisher, group?.id, itemKey, todo?.id, todo?.in_audience, todo?.my_read, todoPublisher]);

  useEffect(() => {
    let active = true;
    setReadStatus(null);
    setProgress(null);
    setPrompt(null);
    if (!group || !target) return () => { active = false; };
    if (event?.can_manage || eventPublisher) {
      void controllerRef.current.eventReadStatus(event.id, event.occurrence_date)
        .then(result => { if (active) setReadStatus(result); })
        .catch(() => undefined);
    }
    if (todo?.can_manage || todoPublisher) {
      void controllerRef.current.todoProgress(todo.id)
        .then(result => { if (active) setProgress(result); })
        .catch(() => undefined);
    }
    return () => { active = false; };
  }, [event?.can_manage, event?.id, event?.occurrence_date, eventPublisher, group?.id, itemKey, todo?.can_manage, todo?.id, todoPublisher]);

  if (!target || !group) return null;
  const activeGroup = group;

  async function refreshProgress() {
    if (!todo) return;
    try { setProgress(await controller.todoProgress(todo.id)); } catch { /* 主操作已完成，列表刷新失败不阻断 */ }
  }

  async function nudgeEvent() {
    if (!event || busy) return;
    setBusy('nudge-event');
    try { setReadStatus(await controller.nudgeEvent(event.id, event.occurrence_date)); }
    catch (error) { Alert.alert('提醒失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { setBusy(null); }
  }

  async function nudgeTodo(type: 'read' | 'complete') {
    if (!todo || busy) return;
    setBusy(`nudge-todo-${type}`);
    try { setProgress(await controller.nudgeTodo(todo.id, type)); }
    catch (error) { Alert.alert('提醒失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { setBusy(null); }
  }

  async function toggleTodo() {
    if (!todo || busy) return;
    setBusy('toggle');
    try { await controller.toggleTodo(todo.id, !todo.completed, activeGroup.id); await refreshProgress(); }
    catch (error) { Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { setBusy(null); }
  }

  async function setReminder(enabled: boolean, minutes?: number | null) {
    if (!event || busy) return;
    setBusy('reminder');
    try { await controller.changeEventReminder(activeGroup.id, event.id, event.occurrence_date, enabled, minutes); }
    catch (error) { Alert.alert('提醒设置失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { setBusy(null); }
  }

  function chooseDeleteEventScope() {
    if (!event) return;
    const remove = (scope: 'occurrence' | 'following' | 'series') => {
      void (async () => {
        setBusy('delete');
        try { await controller.removeEvent(activeGroup.id, event.id, scope, event.occurrence_date); modalRef.current?.close(); }
        catch (error) { Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })();
    };
    if (!event.recurring) {
      Alert.alert('删除群日程', '删除后无法恢复。', [
        { text: '取消', style: 'cancel' },
        { text: '删除', style: 'destructive', onPress: () => remove('series') },
      ]);
      return;
    }
    Alert.alert('删除重复日程', undefined, [
      { text: '取消', style: 'cancel' },
      { text: '仅本次', onPress: () => remove('occurrence') },
      { text: '本次及以后', onPress: () => remove('following') },
      { text: '整个系列', style: 'destructive', onPress: () => remove('series') },
    ]);
  }

  function confirmDeleteTodo() {
    if (!todo || busy) return;
    Alert.alert('删除群待办', '所有成员都将失去该待办，且无法恢复。', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => { void (async () => {
        setBusy('delete');
        try { await controller.removeTodo(activeGroup.id, todo.id); modalRef.current?.close(); }
        catch (error) { Alert.alert('删除失败', error instanceof Error ? error.message : '请稍后重试'); }
        finally { setBusy(null); }
      })(); } },
    ]);
  }

  function openPrompt(kind: 'feedback' | 'return', member: GroupTodoMemberState) {
    if (!isActiveMember(member.member_status)) return;
    setPrompt({ kind, member, initial: kind === 'feedback' ? member.feedback || '' : '' });
    setPromptText(kind === 'feedback' ? member.feedback || '' : '');
  }

  async function submitPrompt() {
    if (!prompt || !todo || busy) return;
    const text = promptText.trim();
    if (!text) { Alert.alert(prompt.kind === 'return' ? '请填写打回原因' : '请填写反馈'); return; }
    setBusy(prompt.kind);
    try {
      if (prompt.kind === 'feedback') await controller.feedbackTodo(activeGroup.id, todo.id, prompt.member.user_id, text);
      else await controller.returnTodo(activeGroup.id, todo.id, prompt.member.user_id, text);
      setPrompt(null);
      setPromptText('');
      await refreshProgress();
    } catch (error) {
      Alert.alert('提交失败', error instanceof Error ? error.message : '请稍后重试');
    } finally { setBusy(null); }
  }

  const eventAttachmentCount = event?.attachments?.length ?? 0;
  const eventDate = event ? dateFromKey(event.occurrence_date) : null;
  const unreadEventMembers = (readStatus?.members ?? []).filter(member => isActiveMember(member.member_status) && !member.read);
  const eventRemindLabel = unreadEventMembers.length > 0
    && unreadEventMembers.every(member => member.read_reminded_at) ? '再次提醒未读' : '提醒未读';
  const unreadTodoMembers = recipientMembers.filter(member => isActiveMember(member.member_status) && !member.read);
  const incompleteTodoMembers = recipientMembers.filter(member => isActiveMember(member.member_status) && !member.completed);
  const todoReadRemindLabel = unreadTodoMembers.length > 0 && unreadTodoMembers.every(member => member.read_reminded_at)
    ? '再次提醒未读' : '提醒未读';
  const todoCompleteRemindLabel = incompleteTodoMembers.length > 0
    && incompleteTodoMembers.every(member => member.completed_reminded_at) ? '再次提醒未完成' : '提醒未完成';
  return <GroupScreenModal ref={modalRef} onClose={onClose}>
    <GroupModalSafeArea style={gs.modalSafe}>
      <View style={gs.pageHeader}>
        <Pressable onPress={() => modalRef.current?.close()} style={gs.headerButton} accessibilityRole="button" accessibilityLabel="关闭详情"><MaterialDesignIcons name="chevron-left" size={27} color={inkStrong} /></Pressable>
        <Text style={gs.pageHeaderCenterTitle}>{event ? '群日程详情' : '群待办详情'}</Text>
        <View style={gs.headerButton} />
      </View>
      <ScrollView contentContainerStyle={gs.modalScroll}>
        <View style={gs.card}>
          <View style={gs.cardTop}>
            <View style={[gs.badge, todo && gs.badgeTodo]}><Text style={[gs.badgeText, todo && gs.badgeTodoText]}>{event ? '群日程' : '群待办'}</Text></View>
            <Text style={gs.groupTag}>{activeGroup.name}</Text>
          </View>
          <Text style={[gs.cardTitle, { fontSize: 20 }]}>{event ? event.title : todo?.title}</Text>
          {event && <>
            {eventDate && <DetailRow icon="calendar-outline" label="日期" value={formatChineseDate(eventDate)} />}
            <DetailRow icon="clock-outline" label="时间" value={groupEventTime(event)} />
            {!!event.place_name && <DetailRow icon="map-marker-outline" label="地点" value={[event.place_name, event.address].filter(Boolean).join(' · ')} />}
            {!!event.notes && <DetailRow icon="text-box-outline" label="备注" value={event.notes} />}
            <DetailRow icon="account-check-outline" label="发布范围" value={groupMemberAudienceLabel(event.audience_mode, event.member_ids)} />
            {event.recurring && <DetailRow icon="repeat" label="重复" value="重复日程，可单独调整本次" />}
            {eventAttachmentCount > 0 && <AttachmentRows token={token} attachments={event.attachments} />}
          </>}
          {todo && <>
            <DetailRow icon="calendar-clock-outline" label="截止时间" value={groupTodoDueLabel(todo.due_at)} />
            {!!todo.place_name && <DetailRow icon="map-marker-outline" label="地点" value={todo.place_name} />}
            <DetailRow icon="account-check-outline" label="发布范围" value={groupMemberAudienceLabel(todo.audience_mode, todo.member_ids)} />
            {todo.feedback && <DetailRow icon="message-text-outline" label="管理员反馈" value={todo.feedback} />}
            {todo.return_reason && <DetailRow icon="backup-restore" label="打回原因" value={todo.return_reason} />}
            {(todo.attachments?.length ?? 0) > 0 && <AttachmentRows token={token} attachments={todo.attachments} />}
          </>}
        </View>

        {event && event.in_audience && !eventPublisher && <>
          <Text style={gs.sectionTitle}>我的提醒</Text>
          <View style={gs.card}>
            <View style={gs.choiceRow}>
              <Pressable disabled={busy != null} onPress={() => void setReminder(false)} style={[gs.choice, !event.my_reminder_enabled && gs.choiceActive]}><Text style={[gs.choiceText, !event.my_reminder_enabled && gs.choiceTextActive]}>不提醒</Text></Pressable>
              {[{ value: 0, label: '准时' }, { value: 10, label: '10 分钟前' }, { value: 30, label: '30 分钟前' }, { value: 60, label: '1 小时前' }].map(option => {
                const active = event.my_reminder_enabled && event.my_reminder_minutes === option.value;
                return <Pressable key={option.value} disabled={busy != null} onPress={() => void setReminder(true, option.value)} style={[gs.choice, active && gs.choiceActive]}><Text style={[gs.choiceText, active && gs.choiceTextActive]}>{option.label}</Text></Pressable>;
              })}
            </View>
          </View>
        </>}

        {todo && todo.in_audience && !todoPublisher && <View style={gs.card}>
          <View style={gs.inlineRow}>
            <View style={gs.inlineGrow}>
              <Text style={gs.rowTitle}>{todo.completed ? '你已完成' : '待你处理'}</Text>
              <Text style={gs.rowSubtitle}>{todo.completed ? `完成于 ${shortDateTime(todo.completed_at) || '刚才'}` : '完成后立即生效，无需审核'}</Text>
            </View>
            <Pressable disabled={busy != null || !todo.can_complete} onPress={() => void toggleTodo()} style={[gs.actionButton, todo.completed ? gs.actionButtonPrimary : {}, !todo.can_complete && gs.actionButtonDisabled]}>
              <MaterialDesignIcons name={todo.completed ? 'check-circle' : 'circle-outline'} size={18} color={todo.completed ? surface : inkStrong} />
              <Text style={[todo.completed ? gs.actionButtonPrimaryText : gs.actionButtonText]}>{busy === 'toggle' ? '同步中…' : todo.completed ? '已完成' : '标记完成'}</Text>
            </Pressable>
          </View>
          {!todo.can_complete && <Text style={[gs.helper, { color: '#b53e38' }]}>待办已截止，且你在发布后加入，仅可查看。</Text>}
        </View>}

        {event && (event.can_manage || eventPublisher) && <>
          <Text style={gs.sectionTitle}>已读情况</Text>
          <View style={gs.card}>
            <Text style={gs.rowTitle}>已读 {readStatus?.read_count ?? 0} 人 · 未读 {readStatus?.unread_count ?? 0} 人</Text>
            {(readStatus?.members ?? []).map(member => <View key={member.user_id} style={gs.progressRow}>
              <View style={gs.inlineRow}>
                <Text style={[gs.progressName, gs.inlineGrow]}>{member.nickname}{memberStateSuffix(member.member_status)}</Text>
                <Text style={[gs.muted, member.read && gs.successText]}>{member.read ? '已读' : member.read_reminded_at ? '未读 · 已提醒' : '未读'}</Text>
              </View>
              {member.read_at && <Text style={gs.progressState}>{shortDateTime(member.read_at)}</Text>}
            </View>)}
            {eventPublisher && unreadEventMembers.length > 0 && <Pressable
              disabled={busy != null}
              onPress={() => void nudgeEvent()}
              style={[gs.secondaryButton, busy != null && gs.actionButtonDisabled]}
              accessibilityRole="button"
            >
              <Text style={gs.secondaryButtonText}>{busy === 'nudge-event' ? '发送中…' : `${eventRemindLabel}（${unreadEventMembers.length}）`}</Text>
            </Pressable>}
            {!readStatus && <Text style={gs.helper}>正在加载已读情况…</Text>}
          </View>
        </>}

        {todo && (todo.can_manage || todoPublisher) && <>
          <Text style={gs.sectionTitle}>成员完成情况</Text>
          <View style={gs.card}>
            <Text style={gs.rowTitle}>已完成 {progress?.completed_count ?? 0} / {progress?.recipient_count ?? 0} 人 · 已读 {progress?.read_count ?? 0} 人</Text>
            {recipientMembers.map(member => <View key={member.user_id} style={gs.progressRow}>
              <View style={gs.inlineRow}>
                <View style={gs.inlineGrow}>
                  <Text style={gs.progressName}>{member.nickname}{memberStateSuffix(member.member_status)}</Text>
                  <Text style={gs.progressState}>{member.completed ? `已完成${member.completed_at ? ` · ${shortDateTime(member.completed_at)}` : ''}` : member.completed_reminded_at ? '待完成 · 已提醒' : '待完成'} · {member.read ? '已读' : member.read_reminded_at ? '未读 · 已提醒' : '未读'}</Text>
                </View>
                {isActiveMember(member.member_status) && <Pressable onPress={() => openPrompt('feedback', member)} style={gs.smallButton} accessibilityRole="button"><Text style={gs.smallButtonText}>反馈</Text></Pressable>}
                {isActiveMember(member.member_status) && member.completed && <Pressable onPress={() => openPrompt('return', member)} style={gs.smallButton} accessibilityRole="button"><Text style={[gs.smallButtonText, gs.dangerText]}>打回</Text></Pressable>}
              </View>
              {member.feedback && <Text style={gs.progressState}>反馈：{member.feedback}</Text>}
              {member.return_reason && <Text style={[gs.progressState, gs.dangerText]}>打回原因：{member.return_reason}</Text>}
            </View>)}
            {todoPublisher && unreadTodoMembers.length > 0 && <Pressable
              disabled={busy != null}
              onPress={() => void nudgeTodo('read')}
              style={[gs.secondaryButton, busy != null && gs.actionButtonDisabled]}
              accessibilityRole="button"
            >
              <Text style={gs.secondaryButtonText}>{busy === 'nudge-todo-read' ? '发送中…' : `${todoReadRemindLabel}（${unreadTodoMembers.length}）`}</Text>
            </Pressable>}
            {todoPublisher && incompleteTodoMembers.length > 0 && <Pressable
              disabled={busy != null}
              onPress={() => void nudgeTodo('complete')}
              style={[gs.secondaryButton, busy != null && gs.actionButtonDisabled]}
              accessibilityRole="button"
            >
              <Text style={gs.secondaryButtonText}>{busy === 'nudge-todo-complete' ? '发送中…' : `${todoCompleteRemindLabel}（${incompleteTodoMembers.length}）`}</Text>
            </Pressable>}
            {!progress && <Text style={gs.helper}>正在加载成员完成情况…</Text>}
          </View>
        </>}

        {((event && event.can_manage) || (todo && todo.can_manage)) && <View style={gs.smallButtonRow}>
          <Pressable disabled={busy != null} onPress={() => { if (event) onEditEvent(event); else if (todo) onEditTodo(todo); }} style={[gs.actionButton, { flex: 1 }]} accessibilityRole="button"><MaterialDesignIcons name="pencil-outline" size={18} color={inkStrong} /><Text style={gs.actionButtonText}>编辑</Text></Pressable>
          <Pressable disabled={busy != null} onPress={event ? chooseDeleteEventScope : confirmDeleteTodo} style={[gs.actionButton, { flex: 1 }]} accessibilityRole="button"><MaterialDesignIcons name="delete-outline" size={18} color="#b53e38" /><Text style={[gs.actionButtonText, gs.dangerText]}>删除</Text></Pressable>
        </View>}
      </ScrollView>

      {prompt && <View style={StyleSheet.absoluteFill}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.38)' }]} onPress={() => setPrompt(null)} accessibilityRole="button" accessibilityLabel="关闭" />
        <View style={gs.promptBackdrop}>
          <View style={gs.promptCard}>
            <Text style={gs.promptTitle}>{prompt.kind === 'feedback' ? `给 ${prompt.member.nickname} 反馈` : `打回 ${prompt.member.nickname} 的完成记录`}</Text>
            <Text style={gs.promptBody}>{prompt.kind === 'feedback' ? '该成员会收到通知。' : '打回后该成员将恢复为待处理。'}</Text>
            <TextInput
              value={promptText}
              onChangeText={setPromptText}
              multiline
              maxLength={2000}
              placeholder={prompt.kind === 'feedback' ? '请输入反馈内容' : '请输入打回原因'}
              style={[gs.formInput, gs.formMultiline, { marginTop: 14 }]}
            />
            <View style={gs.smallButtonRow}>
              <Pressable disabled={busy != null} onPress={() => setPrompt(null)} style={[gs.actionButton, { flex: 1 }]}><Text style={gs.actionButtonText}>取消</Text></Pressable>
              <Pressable disabled={busy != null || !promptText.trim()} onPress={() => void submitPrompt()} style={[gs.actionButton, gs.actionButtonPrimary, { flex: 1 }, (busy != null || !promptText.trim()) && gs.actionButtonDisabled]}><Text style={gs.actionButtonPrimaryText}>{busy ? '提交中…' : '提交'}</Text></Pressable>
            </View>
          </View>
        </View>
      </View>}
    </GroupModalSafeArea>
  </GroupScreenModal>;
}
