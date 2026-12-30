import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useAppDialog } from '../../shared/components/AppDialog';
import { eventAnchorTime } from '../../shared/domain/schedule';
import type { GroupAnnouncement, GroupEventItem, GroupTodoItem } from '../../shared/models/api';
import { accent, iconMuted, inkStrong } from '../../shared/styles/theme';
import { GroupContentEditor } from './GroupContentEditor';
import type { GroupContentEditorTarget } from './GroupContentEditor';
import { GroupAvatar, GroupPageHeader } from './GroupPageHeader';
import { GroupItemDetailModal } from './GroupItemDetailModal';
import { GroupManageModal } from './GroupManageModal';
import { GroupModalSafeArea } from './GroupModalSafeArea';
import { GroupScreenModal } from './GroupScreenModal';
import type { GroupScreenModalHandle } from './GroupScreenModal';
import { groupEventTime, groupMemberAudienceLabel, groupRoleLabel, groupTodoDueLabel, shortDateTime } from './groupFormat';
import { groupStyles as gs } from './groupStyles';
import type { GroupsController } from './useGroupsController';

type Props = {
  token: string | null;
  currentUserId: number | null;
  userDataFetching: boolean;
  controller: GroupsController;
  onBack: () => void;
  onCloseFocusedDetail?: () => void;
};

type DetailTab = '全部' | '日程' | '待办' | '成员';
type DetailTarget = { kind: 'event'; id: number; occurrenceDate: string } | { kind: 'todo'; id: number };
type ManageSection = 'root' | 'info' | 'announcements' | 'invite' | 'join' | 'members' | 'settings';

export function GroupDetailScreen({ token, currentUserId, userDataFetching, controller, onBack, onCloseFocusedDetail }: Props) {
  const Alert = useAppDialog();
  const {
    selectedGroup: group, selectedEvents: events, selectedTodos: todos, members, announcements,
    joinRequests, inviteCode, detailLoading, focusTarget, clearFocusTarget,
  } = controller;
  const [tab, setTab] = useState<DetailTab>('全部');
  const [refreshing, setRefreshing] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [manageSection, setManageSection] = useState<ManageSection>('info');
  const [detailTarget, setDetailTarget] = useState<DetailTarget | null>(null);
  const [editorTarget, setEditorTarget] = useState<GroupContentEditorTarget | null>(null);
  const [announcementsOpen, setAnnouncementsOpen] = useState(false);
  const [detailFromFocus, setDetailFromFocus] = useState(false);
  const announcementsRef = useRef<GroupScreenModalHandle>(null);

  const sortedEvents = useMemo(() => [...events].sort((left, right) => eventAnchorTime(left) - eventAnchorTime(right)), [events]);
  const sortedTodos = useMemo(() => [...todos].sort((left, right) => {
    if (left.completed !== right.completed) return left.completed ? 1 : -1;
    const leftTime = left.due_at ? new Date(left.due_at).getTime() : Number.POSITIVE_INFINITY;
    const rightTime = right.due_at ? new Date(right.due_at).getTime() : Number.POSITIVE_INFINITY;
    return leftTime - rightTime;
  }), [todos]);
  const activeMembers = useMemo(() => members.filter(member => member.status === 'active'), [members]);

  useEffect(() => {
    if (!focusTarget || !group || focusTarget.groupId !== group.id) return;
    if (focusTarget.kind === 'event') {
      const found = events.find(item => item.id === focusTarget.eventId && item.occurrence_date === focusTarget.occurrenceDate);
      if (found) {
        setManageOpen(false);
        setAnnouncementsOpen(false);
        setEditorTarget(null);
        setTab('日程');
        setDetailFromFocus(true);
        setDetailTarget({ kind: 'event', id: found.id, occurrenceDate: found.occurrence_date });
        clearFocusTarget();
        return;
      }
    } else {
      const found = todos.find(item => item.id === focusTarget.todoId);
      if (found) {
        setManageOpen(false);
        setAnnouncementsOpen(false);
        setEditorTarget(null);
        setTab('待办');
        setDetailFromFocus(true);
        setDetailTarget({ kind: 'todo', id: found.id });
        clearFocusTarget();
        return;
      }
    }
    // 群基础信息与全局日程/待办可能分批返回；数据仍在加载时不能提前清掉定位目标。
    if (detailLoading || userDataFetching) return;
    const timer = setTimeout(() => {
      const stillExists = focusTarget.kind === 'event'
        ? events.some(item => item.id === focusTarget.eventId && item.occurrence_date === focusTarget.occurrenceDate)
        : todos.some(item => item.id === focusTarget.todoId);
      if (!stillExists) clearFocusTarget();
    }, 2500);
    return () => clearTimeout(timer);
  }, [clearFocusTarget, detailLoading, events, focusTarget, group, todos, userDataFetching]);

  const detailModalTarget = useMemo(() => {
    if (!detailTarget) return null;
    if (detailTarget.kind === 'event') {
      const item = events.find(entry => entry.id === detailTarget.id && entry.occurrence_date === detailTarget.occurrenceDate);
      return item ? { kind: 'event' as const, item } : null;
    }
    const item = todos.find(entry => entry.id === detailTarget.id);
    return item ? { kind: 'todo' as const, item } : null;
  }, [detailTarget, events, todos]);

  if (!group) {
    return <View style={{ flex: 1 }}>
      <GroupPageHeader title="群组详情" onBack={onBack} />
      <View style={gs.emptyCard}>
        {detailLoading ? <ActivityIndicator color={accent} /> : <>
          <MaterialDesignIcons name="account-group-outline" size={30} color={iconMuted} />
          <Text style={gs.emptyText}>群组不存在或你已不在群内</Text>
          <Pressable onPress={onBack} style={gs.secondaryButton}><Text style={gs.secondaryButtonText}>返回群组列表</Text></Pressable>
        </>}
      </View>
    </View>;
  }

  const canManage = group.role === 'owner' || group.role === 'admin';
  const latestAnnouncement = announcements[0] ?? null;
  const groupId = group.id;

  async function refresh() {
    setRefreshing(true);
    try { await controller.refresh(groupId); }
    catch (error) { Alert.alert('刷新失败', error instanceof Error ? error.message : '请稍后重试'); }
    finally { setRefreshing(false); }
  }

  function openManage(section: ManageSection = 'root') {
    setManageSection(section);
    setManageOpen(true);
  }

  function publishContent() {
    Alert.alert('发布内容', undefined, [
      { text: '发布群日程', secondary: true, onPress: () => setEditorTarget({ kind: 'event' }) },
      { text: '发布群待办', secondary: true, onPress: () => setEditorTarget({ kind: 'todo' }) },
      { text: '取消', style: 'cancel' },
    ]);
  }

  function openDetail(target: DetailTarget) {
    setDetailFromFocus(false);
    setDetailTarget(target);
  }

  function closeDetail() {
    setDetailTarget(null);
    if (detailFromFocus) {
      setDetailFromFocus(false);
      onCloseFocusedDetail?.();
    }
  }

  function recurrenceShortLabel(item: GroupEventItem) {
    if (!item.recurring) return '';
    if (!item.recurrence) return '重复';
    const unit = item.recurrence.unit === 'day' ? '天' : item.recurrence.unit === 'week' ? '周' : item.recurrence.unit === 'month' ? '月' : '年';
    return item.recurrence.interval === 1 ? `每${unit}` : `每${item.recurrence.interval}${unit}`;
  }

  function renderEventCard(item: GroupEventItem) {
    const audience = groupMemberAudienceLabel(item.audience_mode, item.member_ids);
    const publisher = item.publisher_id != null && currentUserId != null && item.publisher_id === currentUserId;
    const footerText = publisher ? '你发布的内容'
      : item.in_audience ? (item.my_read ? '我已读' : '未读')
        : '查看已读情况';
    return <Pressable
      key={`${item.id}-${item.occurrence_date}`}
      onPress={() => openDetail({ kind: 'event', id: item.id, occurrenceDate: item.occurrence_date })}
      style={({ pressed }) => [gs.contentCard, pressed && gs.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={`查看群日程：${item.title}`}
    >
      <View style={gs.contentCardTop}>
        <View style={gs.badge}><Text style={gs.badgeText}>日程</Text></View>
        <View style={gs.contentTags}>
          {item.recurring && <View style={gs.recurrenceTag}><MaterialDesignIcons name="repeat" size={11} color="#9a5b20" /><Text style={gs.recurrenceTagText}>{recurrenceShortLabel(item)}</Text></View>}
          {!!audience && <Text style={gs.scopeTag}>{audience}</Text>}
        </View>
      </View>
      <Text style={gs.cardTitle}>{item.title}</Text>
      <View style={gs.contentMetaRow}>
        <MaterialDesignIcons name="calendar-outline" size={14} color={iconMuted} />
        <Text style={gs.contentMetaText}>{groupEventTime(item)}</Text>
      </View>
      {!!item.place_name && <View style={gs.contentMetaRow}>
        <MaterialDesignIcons name="map-marker-outline" size={14} color={iconMuted} />
        <Text style={gs.contentMetaText} numberOfLines={1}>{item.place_name}</Text>
      </View>}
      <View style={gs.contentFooter}>
        <Text style={gs.cardFooterText}>{footerText}</Text>
        <View style={gs.rowTail}><Text style={gs.contentFooterLink}>查看详情</Text><MaterialDesignIcons name="chevron-right" size={16} color={iconMuted} /></View>
      </View>
    </Pressable>;
  }

  function renderTodoCard(item: GroupTodoItem) {
    const publisher = item.publisher_id != null && currentUserId != null && item.publisher_id === currentUserId;
    const managerSummary = publisher ? '你发布的内容'
      : item.can_manage
        ? `已完成 ${item.completed_count ?? 0}/${item.recipient_count ?? 0} · 已读 ${item.read_count ?? 0}`
        : item.in_audience
          ? (item.completed ? '你已完成' : item.can_complete ? '待你处理' : '仅可查看')
          : '查看完成情况';
    return <Pressable
      key={item.id}
      onPress={() => openDetail({ kind: 'todo', id: item.id })}
      style={({ pressed }) => [gs.contentCard, pressed && gs.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={`查看群待办：${item.title}`}
    >
      <View style={gs.contentCardTop}>
        <View style={[gs.badge, gs.badgeTodo]}><Text style={[gs.badgeText, gs.badgeTodoText]}>待办</Text></View>
        <View style={gs.contentTags}><Text style={gs.scopeTag}>{groupMemberAudienceLabel(item.audience_mode, item.member_ids)}</Text></View>
      </View>
      <Text style={[gs.cardTitle, item.in_audience && item.completed && { color: '#777777' }]}>{item.title}</Text>
      <View style={gs.contentMetaRow}>
        <MaterialDesignIcons name="clock-outline" size={14} color={iconMuted} />
        <Text style={gs.contentMetaText}>{groupTodoDueLabel(item.due_at)}</Text>
      </View>
      {!!item.place_name && <View style={gs.contentMetaRow}>
        <MaterialDesignIcons name="map-marker-outline" size={14} color={iconMuted} />
        <Text style={gs.contentMetaText} numberOfLines={1}>{item.place_name}</Text>
      </View>}
      <View style={gs.contentFooter}>
        <Text style={[gs.cardFooterText, item.in_audience && item.completed && gs.successText]}>{managerSummary}</Text>
        <View style={gs.rowTail}><Text style={gs.contentFooterLink}>查看详情</Text><MaterialDesignIcons name="chevron-right" size={16} color={iconMuted} /></View>
      </View>
    </Pressable>;
  }

  const hasContent = tab === '日程' ? sortedEvents.length > 0 : tab === '待办' ? sortedTodos.length > 0 : sortedEvents.length + sortedTodos.length > 0;
  const emptyLabel = tab === '日程' ? '暂无日程' : tab === '待办' ? '暂无待办' : '还没有内容';
  return <View style={{ flex: 1 }}>
    <GroupPageHeader title="群组详情" onBack={onBack} rightIcon="dots-horizontal" onRightPress={() => openManage('root')} rightLabel="群组管理" />
    <ScrollView
      contentContainerStyle={gs.scrollContentTight}
      alwaysBounceVertical
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={inkStrong} colors={[inkStrong]} />}
    >
      <View style={gs.groupHero}>
        <GroupAvatar name={group.name} url={group.avatar_url} size={56} />
        <View style={gs.rowGrow}>
          <Text style={gs.groupHeroTitle} numberOfLines={1}>{group.name}</Text>
          <Text style={gs.groupHeroMeta}>{group.member_count} 位成员{group.role && group.role !== 'member' ? ` · ${groupRoleLabel(group.role)}` : ''}</Text>
        </View>
      </View>

      {canManage && <View style={gs.actionGrid}>
        <Pressable onPress={() => openManage('invite')} style={gs.actionGridButton} accessibilityRole="button"><MaterialDesignIcons name="account-plus-outline" size={17} color={inkStrong} /><Text style={gs.actionGridText}>邀请成员</Text></Pressable>
        <Pressable onPress={publishContent} style={gs.actionGridButton} accessibilityRole="button"><MaterialDesignIcons name="plus" size={17} color={inkStrong} /><Text style={gs.actionGridText}>发布内容</Text></Pressable>
      </View>}

      {latestAnnouncement && <Pressable onPress={() => setAnnouncementsOpen(true)} style={gs.noticeCard} accessibilityRole="button">
        <View style={gs.noticeCopy}>
          <Text style={gs.noticeLabel}>群公告</Text>
          <Text style={gs.noticeTextCompact} numberOfLines={2}>{latestAnnouncement.content}</Text>
        </View>
        <MaterialDesignIcons name="chevron-right" size={18} color={iconMuted} />
      </Pressable>}

      <View style={gs.tabs}>
        {(['全部', '日程', '待办', '成员'] as const).map(item => <Pressable key={item} onPress={() => setTab(item)} style={[gs.tab, tab === item && gs.tabActive]} accessibilityRole="tab" accessibilityState={{ selected: tab === item }}>
          <Text style={[gs.tabText, tab === item && gs.tabTextActive]}>{item}</Text>
        </Pressable>)}
      </View>

      {tab === '成员' ? <View style={gs.listCard}>
          {activeMembers.map((member, index) => {
            return <Pressable
              key={member.user_id}
              onPress={() => { if (canManage) openManage('members'); }}
              style={[gs.navRow, index < activeMembers.length - 1 && gs.navRowDivider]}
              accessibilityRole={canManage ? 'button' : 'text'}
            >
              <GroupAvatar name={member.nickname} url={member.avatar_url} size={36} />
              <View style={gs.rowGrow}>
                <Text style={gs.rowTitle} numberOfLines={1}>{member.nickname}</Text>
              </View>
              <Text style={gs.scopeTag}>{groupRoleLabel(member.role)}</Text>
              {canManage && <MaterialDesignIcons name="chevron-right" size={20} color={iconMuted} />}
            </Pressable>;
          })}
        </View> : !hasContent ? <View style={gs.emptyCard}><Text style={gs.emptyText}>{emptyLabel}</Text></View> : tab === '全部' ? <>
          {sortedEvents.map(renderEventCard)}
          {sortedTodos.map(renderTodoCard)}
        </> : tab === '日程' ? sortedEvents.map(renderEventCard) : sortedTodos.map(renderTodoCard)}
    </ScrollView>

    {announcementsOpen && <GroupScreenModal ref={announcementsRef} onClose={() => setAnnouncementsOpen(false)}>
      <GroupModalSafeArea style={gs.modalSafe}>
        <GroupPageHeader title="群公告" onBack={() => announcementsRef.current?.close()} />
        <ScrollView contentContainerStyle={gs.modalScroll}>
          {announcements.length === 0 ? <View style={gs.emptyCard}><Text style={gs.emptyText}>暂无群公告</Text></View> : announcements.map((item: GroupAnnouncement) => <View key={item.id} style={gs.card}>
            <Text style={gs.cardMeta}>{item.author_nickname} · {shortDateTime(item.updated_at || item.created_at)}</Text>
            <Text style={gs.announcementText}>{item.content}</Text>
          </View>)}
          {canManage && <Pressable onPress={() => { setAnnouncementsOpen(false); openManage('announcements'); }} style={gs.secondaryButton}><Text style={gs.secondaryButtonText}>管理公告</Text></Pressable>}
        </ScrollView>
      </GroupModalSafeArea>
    </GroupScreenModal>}

    {manageOpen && <GroupManageModal
      token={token}
      currentUserId={currentUserId}
      controller={controller}
      group={group}
      members={members}
      announcements={announcements}
      joinRequests={joinRequests}
      initialSection={manageSection}
      onClose={() => setManageOpen(false)}
      onLeftOrDissolved={() => { setManageOpen(false); onBack(); }}
    />}

    {detailModalTarget && <GroupItemDetailModal
      token={token}
      currentUserId={currentUserId}
      group={group}
      target={detailModalTarget}
      members={members}
      controller={controller}
      onClose={closeDetail}
      onEditEvent={item => { setDetailTarget(null); setDetailFromFocus(false); setEditorTarget({ kind: 'event', item }); }}
      onEditTodo={item => { setDetailTarget(null); setDetailFromFocus(false); setEditorTarget({ kind: 'todo', item }); }}
    />}

    <GroupContentEditor
      token={token}
      currentUserId={currentUserId}
      group={group}
      members={members}
      target={editorTarget}
      onClose={() => setEditorTarget(null)}
      onSaveEvent={async (draft, scope, occurrenceDate) => {
        if (editorTarget?.kind === 'event' && editorTarget.item) {
          return controller.editEvent(group.id, editorTarget.item.id, draft, scope, occurrenceDate);
        }
        return controller.addEvent(group.id, draft);
      }}
      onSaveTodo={async draft => {
        if (editorTarget?.kind === 'todo' && editorTarget.item) {
          return controller.editTodo(group.id, editorTarget.item.id, draft);
        }
        return controller.addTodo(group.id, draft);
      }}
    />
  </View>;
}
