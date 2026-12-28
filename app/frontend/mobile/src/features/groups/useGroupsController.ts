import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  GroupAnnouncement,
  GroupEventItem,
  GroupEventReadStatus,
  GroupInvitation,
  GroupInviteCode,
  GroupJoinRequest,
  GroupJoinResult,
  GroupMember,
  GroupNotification,
  GroupRole,
  GroupSummary,
  GroupTodoItem,
  GroupTodoMemberState,
  GroupTodoProgress,
} from '../../shared/models/api';
import {
  acceptInvitation as acceptInvitationApi,
  approveJoinRequest as approveJoinRequestApi,
  createGroupAnnouncement,
  createGroupEvent,
  createGroupTodo,
  createGroup,
  declineInvitation as declineInvitationApi,
  deleteGroupAnnouncement,
  deleteGroupEvent,
  deleteGroupTodo,
  dissolveGroup as dissolveGroupApi,
  getGroup,
  getGroupEventReadStatus,
  getGroupInviteCode,
  getGroupTodoProgress,
  inviteUserByNumber,
  joinGroupByCode,
  leaveGroup as leaveGroupApi,
  listGroupAnnouncements,
  listGroupMembers,
  listJoinRequests,
  markAllGroupNotificationsRead,
  markGroupEventRead,
  markGroupNotificationRead,
  markGroupTodoRead,
  nudgeGroupEvent,
  nudgeGroupTodo,
  rejectJoinRequest as rejectJoinRequestApi,
  removeGroupMember,
  resetGroupInviteCode,
  returnGroupTodo,
  sendGroupTodoFeedback,
  setGroupEventReminder,
  setGroupMemberRole,
  setGroupPushPreference,
  setGroupTodoCompleted,
  transferGroupOwner,
  updateGroupAnnouncement,
  updateGroupEvent,
  updateGroupTodo,
  updateGroup,
  updateGroupAvatar,
} from './groupService';
import type { GroupDraft, GroupEventDraft, GroupTodoDraft } from './groupService';

export type GroupFocusTarget =
  | { groupId: number; kind: 'event'; eventId: number; occurrenceDate: string }
  | { groupId: number; kind: 'todo'; todoId: number };

type Options = {
  token: string | null;
  groups: GroupSummary[];
  groupEvents: GroupEventItem[];
  groupTodos: GroupTodoItem[];
  groupInvitations: GroupInvitation[];
  groupNotifications: GroupNotification[];
  reload: (token: string) => Promise<void>;
};

export function useGroupsController({ token, groups, groupEvents, groupTodos, groupInvitations, groupNotifications, reload }: Options) {
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [detailGroup, setDetailGroup] = useState<GroupSummary | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [announcements, setAnnouncements] = useState<GroupAnnouncement[]>([]);
  const [joinRequests, setJoinRequests] = useState<GroupJoinRequest[]>([]);
  const [inviteCode, setInviteCode] = useState<GroupInviteCode | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [focusTarget, setFocusTarget] = useState<GroupFocusTarget | null>(null);
  const [focusRequestId, setFocusRequestId] = useState(0);
  const detailGeneration = useRef(0);

  const selectedGroup = useMemo(
    () => (detailGroup?.id === selectedGroupId ? detailGroup : groups.find(group => group.id === selectedGroupId) ?? null),
    [detailGroup, groups, selectedGroupId],
  );
  const selectedEvents = useMemo(
    () => (selectedGroupId == null ? [] : groupEvents.filter(event => event.group_id === selectedGroupId)),
    [groupEvents, selectedGroupId],
  );
  const selectedTodos = useMemo(
    () => (selectedGroupId == null ? [] : groupTodos.filter(todo => todo.group_id === selectedGroupId)),
    [groupTodos, selectedGroupId],
  );
  const unreadNotifications = useMemo(() => groupNotifications.filter(item => !item.read_at).length, [groupNotifications]);

  const requireToken = useCallback(() => {
    if (!token) throw new Error('登录已失效，请重新登录');
    return token;
  }, [token]);

  const loadDetail = useCallback(async (groupId: number) => {
    if (!token) return;
    const requestGeneration = ++detailGeneration.current;
    setDetailLoading(true);
    try {
      const [nextGroup, nextMembers, nextAnnouncements] = await Promise.all([
        getGroup(token, groupId),
        listGroupMembers(token, groupId),
        listGroupAnnouncements(token, groupId),
      ]);
      if (requestGeneration !== detailGeneration.current) return;
      setDetailGroup(nextGroup);
      setMembers(nextMembers);
      setAnnouncements(nextAnnouncements);
      if (nextGroup.role === 'owner' || nextGroup.role === 'admin') {
        const [nextRequests, nextInviteCode] = await Promise.all([
          listJoinRequests(token, groupId).catch(() => []),
          getGroupInviteCode(token, groupId).catch(() => null),
        ]);
        if (requestGeneration !== detailGeneration.current) return;
        setJoinRequests(nextRequests);
        setInviteCode(nextInviteCode);
      } else {
        setJoinRequests([]);
        setInviteCode(null);
      }
    } finally {
      if (requestGeneration === detailGeneration.current) setDetailLoading(false);
    }
  }, [token]);

  const refresh = useCallback(async (groupId?: number | null) => {
    const currentToken = requireToken();
    const targetGroupId = groupId === undefined ? selectedGroupId : groupId;
    await reload(currentToken);
    if (targetGroupId != null) await loadDetail(targetGroupId);
  }, [loadDetail, reload, requireToken, selectedGroupId]);

  const openGroup = useCallback((groupId: number, target: GroupFocusTarget | null = null) => {
    setSelectedGroupId(groupId);
    setFocusTarget(target);
    setFocusRequestId(current => current + 1);
    setMembers([]);
    setAnnouncements([]);
    setJoinRequests([]);
    setInviteCode(null);
    if (token) void loadDetail(groupId).catch(() => undefined);
  }, [loadDetail, token]);

  const closeGroup = useCallback(() => {
    detailGeneration.current += 1;
    setSelectedGroupId(null);
    setDetailGroup(null);
    setMembers([]);
    setAnnouncements([]);
    setJoinRequests([]);
    setInviteCode(null);
    setFocusTarget(null);
    setDetailLoading(false);
  }, []);

  const clearFocusTarget = useCallback(() => setFocusTarget(null), []);

  async function createGroupAndSelect(input: GroupDraft) {
    const currentToken = requireToken();
    const created = await createGroup(currentToken, input);
    setSelectedGroupId(created.id);
    await reload(currentToken);
    await loadDetail(created.id);
    return created;
  }

  async function updateGroupInfo(groupId: number, input: GroupDraft) {
    const currentToken = requireToken();
    const updated = await updateGroup(currentToken, groupId, input);
    setDetailGroup(updated);
    await refresh(groupId);
    return updated;
  }

  async function changeGroupAvatar(groupId: number, attachmentId: number) {
    const currentToken = requireToken();
    const updated = await updateGroupAvatar(currentToken, groupId, attachmentId);
    setDetailGroup(updated);
    await refresh(groupId);
    return updated;
  }

  async function dissolve(groupId: number) {
    const currentToken = requireToken();
    await dissolveGroupApi(currentToken, groupId);
    closeGroup();
    await reload(currentToken);
  }

  async function leave(groupId: number) {
    const currentToken = requireToken();
    await leaveGroupApi(currentToken, groupId);
    closeGroup();
    await reload(currentToken);
  }

  async function transferOwner(groupId: number, userId: number) {
    const currentToken = requireToken();
    try {
      return await transferGroupOwner(currentToken, groupId, userId);
    } finally {
      await refresh(groupId);
    }
  }

  async function setMemberRole(groupId: number, userId: number, role: Exclude<GroupRole, 'owner'>) {
    const currentToken = requireToken();
    try {
      return await setGroupMemberRole(currentToken, groupId, userId, role);
    } finally {
      await refresh(groupId);
    }
  }

  async function removeMember(groupId: number, userId: number) {
    const currentToken = requireToken();
    try {
      await removeGroupMember(currentToken, groupId, userId);
    } finally {
      await refresh(groupId);
    }
  }

  async function joinByCode(code: string, source: 'code' | 'qr' = 'code'): Promise<GroupJoinResult> {
    const currentToken = requireToken();
    const result = await joinGroupByCode(currentToken, code, source);
    await reload(currentToken);
    return result;
  }

  async function inviteByNumber(groupId: number, chronoflowNumber: string) {
    const currentToken = requireToken();
    return inviteUserByNumber(currentToken, groupId, chronoflowNumber);
  }

  async function acceptInvitation(invitationId: number) {
    const currentToken = requireToken();
    const result = await acceptInvitationApi(currentToken, invitationId);
    await reload(currentToken);
    return result;
  }

  async function declineInvitation(invitationId: number) {
    const currentToken = requireToken();
    await declineInvitationApi(currentToken, invitationId);
    await reload(currentToken);
  }

  async function resetInvite(groupId: number) {
    const currentToken = requireToken();
    const next = await resetGroupInviteCode(currentToken, groupId);
    setInviteCode(next);
    return next;
  }

  async function approveJoinRequest(groupId: number, requestId: number) {
    const currentToken = requireToken();
    try {
      return await approveJoinRequestApi(currentToken, groupId, requestId);
    } finally {
      await refresh(groupId);
    }
  }

  async function rejectJoinRequest(groupId: number, requestId: number) {
    const currentToken = requireToken();
    try {
      return await rejectJoinRequestApi(currentToken, groupId, requestId);
    } finally {
      await refresh(groupId);
    }
  }

  async function addAnnouncement(groupId: number, content: string) {
    const currentToken = requireToken();
    try {
      return await createGroupAnnouncement(currentToken, groupId, content);
    } finally {
      await refresh(groupId);
    }
  }

  async function editAnnouncement(groupId: number, announcementId: number, content: string) {
    const currentToken = requireToken();
    try {
      return await updateGroupAnnouncement(currentToken, groupId, announcementId, content);
    } finally {
      await refresh(groupId);
    }
  }

  async function removeAnnouncement(groupId: number, announcementId: number) {
    const currentToken = requireToken();
    try {
      await deleteGroupAnnouncement(currentToken, groupId, announcementId);
    } finally {
      await refresh(groupId);
    }
  }

  async function addEvent(groupId: number, input: GroupEventDraft) {
    const currentToken = requireToken();
    const created = await createGroupEvent(currentToken, groupId, input);
    await refresh(groupId);
    return created;
  }

  async function editEvent(groupId: number, eventId: number, input: GroupEventDraft,
    scope: 'occurrence' | 'following' | 'series', occurrenceDate?: string) {
    const currentToken = requireToken();
    const updated = await updateGroupEvent(currentToken, eventId, input, scope, occurrenceDate);
    await refresh(groupId);
    return updated;
  }

  async function removeEvent(groupId: number, eventId: number,
    scope: 'occurrence' | 'following' | 'series', occurrenceDate?: string) {
    const currentToken = requireToken();
    await deleteGroupEvent(currentToken, eventId, scope, occurrenceDate);
    await refresh(groupId);
  }

  async function markEventRead(groupId: number, eventId: number, occurrenceDate: string) {
    const currentToken = requireToken();
    const updated = await markGroupEventRead(currentToken, eventId, occurrenceDate);
    await reload(currentToken).catch(() => undefined);
    return updated;
  }

  async function eventReadStatus(eventId: number, occurrenceDate: string): Promise<GroupEventReadStatus> {
    return getGroupEventReadStatus(requireToken(), eventId, occurrenceDate);
  }

  async function nudgeEvent(eventId: number, occurrenceDate: string): Promise<GroupEventReadStatus> {
    return nudgeGroupEvent(requireToken(), eventId, occurrenceDate);
  }

  async function changeEventReminder(groupId: number, eventId: number, occurrenceDate: string,
    enabled: boolean, reminderMinutes?: number | null) {
    const currentToken = requireToken();
    const updated = await setGroupEventReminder(currentToken, eventId, occurrenceDate, enabled, reminderMinutes);
    await refresh(groupId);
    return updated;
  }

  async function addTodo(groupId: number, input: GroupTodoDraft) {
    const currentToken = requireToken();
    const created = await createGroupTodo(currentToken, groupId, input);
    await refresh(groupId);
    return created;
  }

  async function editTodo(groupId: number, todoId: number, input: GroupTodoDraft) {
    const currentToken = requireToken();
    const updated = await updateGroupTodo(currentToken, todoId, input);
    await refresh(groupId);
    return updated;
  }

  async function removeTodo(groupId: number, todoId: number) {
    const currentToken = requireToken();
    await deleteGroupTodo(currentToken, todoId);
    await refresh(groupId);
  }

  async function markTodoRead(groupId: number, todoId: number) {
    const currentToken = requireToken();
    const updated = await markGroupTodoRead(currentToken, todoId);
    await reload(currentToken).catch(() => undefined);
    return updated;
  }

  async function toggleTodo(todoId: number, completed: boolean, groupId?: number | null) {
    const currentToken = requireToken();
    const updated = await setGroupTodoCompleted(currentToken, todoId, completed);
    if (groupId != null) await refresh(groupId);
    else await reload(currentToken);
    return updated;
  }

  async function todoProgress(todoId: number): Promise<GroupTodoProgress> {
    return getGroupTodoProgress(requireToken(), todoId);
  }

  async function nudgeTodo(todoId: number, type: 'read' | 'complete'): Promise<GroupTodoProgress> {
    return nudgeGroupTodo(requireToken(), todoId, type);
  }

  async function feedbackTodo(groupId: number, todoId: number, userId: number, feedback: string): Promise<GroupTodoMemberState> {
    const currentToken = requireToken();
    const result = await sendGroupTodoFeedback(currentToken, todoId, userId, feedback);
    await refresh(groupId);
    return result;
  }

  async function returnTodo(groupId: number, todoId: number, userId: number, reason: string): Promise<GroupTodoMemberState> {
    const currentToken = requireToken();
    const result = await returnGroupTodo(currentToken, todoId, userId, reason);
    await refresh(groupId);
    return result;
  }

  async function changePushPreference(groupId: number, enabled: boolean) {
    const currentToken = requireToken();
    const updated = await setGroupPushPreference(currentToken, groupId, enabled);
    setDetailGroup(updated);
    await reload(currentToken);
    return updated;
  }

  async function readNotification(notificationId: number) {
    const currentToken = requireToken();
    await markGroupNotificationRead(currentToken, notificationId);
    await reload(currentToken);
  }

  async function readAllNotifications() {
    const currentToken = requireToken();
    await markAllGroupNotificationsRead(currentToken);
    await reload(currentToken);
  }

  return {
    groups,
    groupInvitations,
    groupNotifications,
    unreadNotifications,
    selectedGroupId,
    selectedGroup,
    selectedEvents,
    selectedTodos,
    members,
    announcements,
    joinRequests,
    inviteCode,
    detailLoading,
    focusTarget,
    focusRequestId,
    openGroup,
    closeGroup,
    clearFocusTarget,
    refresh,
    refreshDetail: () => (selectedGroupId == null ? Promise.resolve() : refresh(selectedGroupId)),
    createGroup: createGroupAndSelect,
    updateGroupInfo,
    changeGroupAvatar,
    dissolve,
    leave,
    transferOwner,
    setMemberRole,
    removeMember,
    joinByCode,
    inviteByNumber,
    acceptInvitation,
    declineInvitation,
    resetInvite,
    approveJoinRequest,
    rejectJoinRequest,
    addAnnouncement,
    editAnnouncement,
    removeAnnouncement,
    addEvent,
    editEvent,
    removeEvent,
    markEventRead,
    eventReadStatus,
    nudgeEvent,
    changeEventReminder,
    addTodo,
    editTodo,
    removeTodo,
    markTodoRead,
    toggleTodo,
    todoProgress,
    nudgeTodo,
    feedbackTodo,
    returnTodo,
    changePushPreference,
    readNotification,
    readAllNotifications,
  };
}

export type GroupsController = ReturnType<typeof useGroupsController>;
