import * as themeTokens from '../shared/styles/theme';
import { danger, iconMuted, inkStrong, surface } from '../shared/styles/theme';
import appConfig from '../../app.json';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StatusBar as NativeStatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../shared/services/api';
import { useUserData } from './useUserData';
import { useAppNavigation } from './useAppNavigation';
import { pageTransitionDirection } from './navigation';
import { useDeepLinkNavigation } from './useDeepLinkNavigation';
import { useRefreshLists } from './useRefreshLists';
import { useTodoController } from '../features/todos/useTodoController';
import { TodoComposerModal } from '../features/todos/TodoComposerModal';
import { useEventController } from '../features/calendar/useEventController';
import { useSystemCalendar } from '../features/calendar/useSystemCalendar';
import { useReminderSync } from '../features/calendar/useReminderSync';
import { useWidgetSync } from '../features/widget/useWidgetSync';
import { useIncomingShare } from '../features/share/useIncomingShare';
import { useIncomingShareFlow } from '../features/share/useIncomingShareFlow';
import { useWidgetInteractions } from '../features/widget/useWidgetInteractions';
import { useProfileController } from '../features/profile/useProfileController';
import { ProfileContent } from '../features/profile/ProfileContent';
import { AppModalHost } from './AppModalHost';
import { useAppUpdateController } from '../features/updates/useAppUpdateController';
import { AppAnnouncementHost } from '../features/announcements/AppAnnouncementHost';
import { useAppDialog } from '../shared/components/AppDialog';
import { PageTransition } from '../shared/components/PageTransition';
import { EventEditorScreen } from '../features/calendar/EventEditorScreen';
import { StatisticsScreen } from '../features/statistics/StatisticsScreen';
import { TodoScreen } from '../features/todos/TodoScreen';
import { CalendarScreen } from '../features/calendar/CalendarScreen';
import { LoginScreen } from '../features/auth/LoginScreen';
import type { LegalPage } from '../features/auth/legalPages';
import { accent } from '../shared/styles/theme';
import { styles } from '../shared/styles/appStyles';
import { useTaskBar } from '../features/taskbar/useTaskBar';
import type { TaskBarShutdown } from '../features/taskbar/useTaskBar';
import { useMapConsent } from '../features/maps/useMapConsent';
import { useMapConsentFlow } from '../features/maps/useMapConsentFlow';
import type { MapEntry } from '../features/maps/mapConsent';
import { useCalendarSearch } from '../features/calendar/useCalendarSearch';
import { useTokenState } from './useTokenState';
import { useAppSession } from './useAppSession';
import { useAccountDeletion } from './useAccountDeletion';
import { AddGroupScreen } from '../features/groups/AddGroupScreen';
import { CreateGroupScreen } from '../features/groups/CreateGroupScreen';
import { GroupDetailScreen } from '../features/groups/GroupDetailScreen';
import { GroupListScreen } from '../features/groups/GroupListScreen';
import { GroupNotificationsScreen } from '../features/groups/GroupNotificationsScreen';
import { JoinGroupScreen } from '../features/groups/JoinGroupScreen';
import { SourceSelectionScreen } from '../features/groups/SourceSelectionScreen';
import { useGroupsController } from '../features/groups/useGroupsController';
import { useGroupPush } from '../features/groups/useGroupPush';
import { useGroupPushNavigation } from '../features/groups/useGroupPushNavigation';
import type { GroupFocusTarget } from '../features/groups/useGroupsController';
import {
  ALL_CONTENT_SOURCE_FILTER,
  filterMixedContent,
  mergeCalendarItems,
  mergeTodoItems,
  pruneContentSourceFilter,
} from '../features/groups/contentSource';
import type { ContentSourceFilter } from '../features/groups/contentSource';
import type { EventItem, GroupJoinResult, TodoItem } from '../shared/models/api';

const APP_VERSION = appConfig.expo.version;
const APP_VERSION_CODE = appConfig.expo.android.versionCode;
const TEST_BUILD_TAG = (process.env.EXPO_PUBLIC_TEST_BUILD_TAG || '').trim();

function ToolbarGlyph({ name, color = inkStrong }: { name: 'history' | 'new' | 'home' | 'stats' | 'todo' | 'groups' | 'profile'; color?: string }) {
  const names = { history: 'menu', new: 'square-edit-outline', home: 'home-outline', stats: 'chart-bar', todo: 'format-list-checkbox', groups: 'account-group-outline', profile: 'account-outline' } as const;
  return <MaterialDesignIcons name={names[name]} size={23} color={color} />;
}

function DeleteGlyph({ color = danger }: { color?: string }) {
  return <MaterialDesignIcons name="delete-outline" size={23} color={color} />;
}

export function AppContent({ onSessionCleared, skipSessionRestore }: { onSessionCleared: (skipRestore: boolean) => void; skipSessionRestore: boolean }) {
  const Alert = useAppDialog();
  const insets = useSafeAreaInsets();
  const { token, sessionToken, setToken, currentToken, sessionGeneration } = useTokenState();
  const { events, todos, groupEvents, groupTodos, groups, groupInvitations, groupNotifications, account, setAccount, load, clear, fetching: userDataFetching } = useUserData(token);
  const groupsController = useGroupsController({
    token,
    groups,
    groupEvents,
    groupTodos,
    groupInvitations,
    groupNotifications,
    reload: load,
  });
  const [contentSourceFilter, setContentSourceFilter] = useState<ContentSourceFilter>(ALL_CONTENT_SOURCE_FILTER);
  const [sourcePageOpen, setSourcePageOpen] = useState(false);
  const [pendingGroupInviteCode, setPendingGroupInviteCode] = useState('');
  const groupDetailReturnTabRef = useRef<'日历' | '待办' | null>(null);
  const mergedCalendarEvents = useMemo(() => mergeCalendarItems(events, groupEvents), [events, groupEvents]);
  const mergedTodos = useMemo(() => mergeTodoItems(todos, groupTodos), [todos, groupTodos]);
  const visibleCalendarEvents = useMemo(
    () => filterMixedContent(mergedCalendarEvents, contentSourceFilter),
    [contentSourceFilter, mergedCalendarEvents],
  );
  const visibleTodos = useMemo(
    () => filterMixedContent(mergedTodos, contentSourceFilter),
    [contentSourceFilter, mergedTodos],
  );
  useWidgetInteractions(token, account?.id ?? null, load);
  const systemCalendar = useSystemCalendar(events, todos, account?.id ?? null);
  useReminderSync(mergedCalendarEvents, token, account?.id ?? null);
  useWidgetSync(events, todos, account?.id ?? null);
  const mapConsent = useMapConsent();
  const taskBar = useTaskBar({ token, userId: account?.id, events, todos, groupEvents, groupTodos, reload: load });
  const taskBarShutdownRef = useRef<TaskBarShutdown>(async () => {});
  taskBarShutdownRef.current = taskBar.shutdown;
  const groupPush = useGroupPush({ token, accountId: account?.id });
  const groupPushUnregisterRef = groupPush.unregisterRef;
  const resetNavigationRef = useRef<() => void>(() => {});
  const [selected, setSelected] = useState(new Date());
  const [month, setMonth] = useState(new Date());
  const [avatarChoiceOpen, setAvatarChoiceOpen] = useState(false);

  const todoController = useTodoController(token, todos, load);
  const { todoComposerOpen, setTodoComposerOpen, todoKeyboardVisible, todoComposerFocused, setTodoMapOpen, addSharedAttachment: addTodoSharedAttachment, todoBulkSelecting, setTodoBulkSelecting, selectedTodoIds, setSelectedTodoIds, todoBulkDeleting, openDraftTodo, openTodoEditor, toggleTodo, deleteTodo, startTodoSelection, toggleTodoSelection, cancelTodoSelection, toggleAllTodos, confirmBulkDeleteTodos, confirmBulkCompleteTodos } = todoController;
  const eventController = useEventController(token, events, selected, load);
  const { bulkSelecting, setBulkSelecting, selectedEventIds, setSelectedEventIds, bulkDeleting, editor, setEditor, title, setPlaceSearchOpen, mapVisible, setMapVisible, addSharedAttachment: addEventSharedAttachment, startEventSelection, toggleEventSelection, cancelEventSelection, confirmBulkDelete, openEditor, openDraftEditor } = eventController;
  const { tab, profileSubpage, calendarSubpage, groupSubpage, title: routeHeading, showBack, navigationDirection, navigateToRoute, navigateTab, openDeepLink, goBack, resetNavigation } = useAppNavigation(
    () => { setTodoComposerOpen(false); setTodoBulkSelecting(false); setSelectedTodoIds(new Set()); Keyboard.dismiss(); },
  );
  resetNavigationRef.current = resetNavigation;
  const previousPage = useRef({ tab, profileSubpage, calendarSubpage, groupSubpage, editor });
  const previousSourcePageOpen = useRef(false);
  const transitionDirectionRef = useRef<'forward' | 'back'>('forward');
  transitionDirectionRef.current = previousSourcePageOpen.current !== sourcePageOpen
    ? (sourcePageOpen ? 'forward' : 'back')
    : pageTransitionDirection(
      previousPage.current,
      { tab, profileSubpage, calendarSubpage, groupSubpage, editor },
      navigationDirection,
      transitionDirectionRef.current,
    );
  useEffect(() => {
    previousPage.current = { tab, profileSubpage, calendarSubpage, groupSubpage, editor };
    previousSourcePageOpen.current = sourcePageOpen;
  });
  useEffect(() => {
    if (groupSubpage !== '加入群组') setPendingGroupInviteCode('');
  }, [groupSubpage]);

  function openGroupDetail(groupId: number, target: GroupFocusTarget | null = null, returnTab: '日历' | '待办' | null = null) {
    setSourcePageOpen(false);
    groupDetailReturnTabRef.current = returnTab;
    groupsController.openGroup(groupId, target);
    openDeepLink({ tab: '群组', groupSubpage: '群详情' });
  }

  function openGroupJoin(code: string) {
    setPendingGroupInviteCode(code);
    openDeepLink({ tab: '群组', groupSubpage: '加入群组' });
  }

  function openGroupEvent(event: EventItem) {
    if (event.source !== 'group' || event.group_id == null) return;
    const occurrenceDate = event.occurrence_date ?? (event.start_at ?? event.end_at ?? '').slice(0, 10);
    openGroupDetail(event.group_id, occurrenceDate ? {
      groupId: event.group_id,
      kind: 'event',
      eventId: event.group_event_id ?? event.id,
      occurrenceDate,
    } : null, '日历');
  }

  function openGroupTodo(todo: TodoItem) {
    if (todo.source !== 'group' || todo.group_id == null) return;
    openGroupDetail(todo.group_id, {
      groupId: todo.group_id,
      kind: 'todo',
      todoId: todo.group_todo_id ?? todo.id,
    }, '待办');
  }

  function handleOpenCalendarItem(event?: EventItem) {
    if (!event) { openEditor(); return; }
    if (event.source === 'group') { openGroupEvent(event); return; }
    openEditor(event);
  }

  function handleOpenTodo(todo: TodoItem) {
    if (todo.source === 'group') { openGroupTodo(todo); return; }
    openTodoEditor(todo);
  }

  function handleToggleTodo(todo: TodoItem) {
    if (todo.source !== 'group') { toggleTodo(todo); return; }
    if (!todo.completed && todo.can_complete === false) return;
    void groupsController.toggleTodo(todo.group_todo_id ?? todo.id, !todo.completed, todo.group_id)
      .catch(error => Alert.alert('操作失败', error instanceof Error ? error.message : '请稍后重试'));
  }

  function handleDeleteTodo(todo: TodoItem) {
    if (todo.source === 'group') return;
    deleteTodo(todo);
  }

  function handleGroupJoined(result: GroupJoinResult) {
    setPendingGroupInviteCode('');
    if (result.status === 'joined') openGroupDetail(result.group_id);
    else openDeepLink({ tab: '群组' });
  }

  function leaveGroupDetail() {
    const returnTab = groupDetailReturnTabRef.current;
    groupDetailReturnTabRef.current = null;
    groupsController.closeGroup();
    if (returnTab) openDeepLink({ tab: returnTab });
    else goBack();
  }

  function dismissFocusedGroupDetail() {
    const returnTab = groupDetailReturnTabRef.current;
    if (!returnTab) return;
    groupDetailReturnTabRef.current = null;
    groupsController.closeGroup();
    openDeepLink({ tab: returnTab });
  }
  const session = useAppSession({
    token, setToken, currentToken, sessionGeneration, load, clear, mapConsent,
    taskBarShutdownRef, groupPushUnregisterRef, resetNavigationRef, onSessionCleared, skipSessionRestore,
  });
  const { booting, permissionsBusy, loadError, setLoadError, policyAccepted, consentDeclined, ageConfirmed, setAgeConfirmed, legalPage, setLegalPage, phone, code, password, loginMode, setPassword, setLoginMode, setPhone, setCode, setError, setCodeMessage, requestCode, signIn, busy, codeSending, codeCooldown, codeMessage, error, toggleAgeConfirmation, clearLocalSession, handleCredentialChange, logout, declinePrivacyConsent, acceptPrivacyConsent } = session;
  const updateController = useAppUpdateController({ booting, policyAccepted, ageConfirmed, legalPageOpen: legalPage !== null, version: APP_VERSION, versionCode: APP_VERSION_CODE });
  // 公告宿主必须覆盖加载页/错误页/登录页，不能只挂在登录后的 AppModalHost。
  const announcementOverlay = <AppAnnouncementHost update={updateController} enabled={!booting && policyAccepted && ageConfirmed && legalPage === null} versionCode={APP_VERSION_CODE} />;
  const [consentPrompt, setConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [resumeConsentPrompt, setResumeConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const profileController = useProfileController(token, account, setAccount, profileSubpage, handleCredentialChange);
  const { deletePromptVisible, deleteBusy, requestAccountDeletion, setDeletePromptVisible, confirmAccountDeletion } = useAccountDeletion({ token, clearLocalSession, setAgeConfirmed });
  const { searchQuery, setSearchQuery, currentItems, eventSearchResults, todoSearchResults, searchText, visibleEvents } = useCalendarSearch(visibleCalendarEvents, visibleTodos, selected);

  const { pullRefreshing, refreshLists } = useRefreshLists({ token, userDataFetching, load });

  const shareFlow = useIncomingShareFlow({
    token,
    navigateToRoute,
    openEventDraft: openDraftEditor,
    addEventSharedAttachment,
    openTodoDraft: openDraftTodo,
    addTodoSharedAttachment,
  });
  useIncomingShare({ token, onEvent: shareFlow.onEvent, onTodo: shareFlow.onTodo });

  useDeepLinkNavigation({
    token,
    accountId: account?.id,
    userDataFetching,
    events,
    todos,
    groupEvents,
    groupTodos,
    openDeepLink,
    openGroupItem: openGroupDetail,
    openGroupJoin,
    openEditor,
    openTodoEditor,
    setSelected,
    setMonth,
    setEditor,
    setTodoComposerOpen,
    setTodoBulkSelecting,
    setSelectedTodoIds,
    setBulkSelecting,
    setSelectedEventIds,
    setSourcePageOpen,
  });
  useGroupPushNavigation({
    token,
    accountId: account?.id,
    groupEvents,
    userDataFetching,
    openGroupItem: openGroupDetail,
    openNotifications: () => openDeepLink({ tab: '群组', groupSubpage: '群通知' }),
  });

  const openMap = useCallback((entry: MapEntry) => {
    if (entry === 'calendar-picker') setMapVisible(true);
    else if (entry === 'calendar-search') setPlaceSearchOpen(true);
    else setTodoMapOpen(true);
  }, [setMapVisible, setPlaceSearchOpen, setTodoMapOpen]);
  const mapConsentFlow = useMapConsentFlow({ mapConsent, openMap, requestMapPrompt: () => setConsentPrompt('map') });
  const { requestMap, acceptMapConsent } = mapConsentFlow;
  const openSourceFilter = useCallback(() => {
    if (bulkSelecting || bulkDeleting || todoBulkSelecting || todoBulkDeleting) return;
    setSourcePageOpen(true);
  }, [bulkDeleting, bulkSelecting, todoBulkDeleting, todoBulkSelecting]);
  const closeSourceFilter = useCallback(() => setSourcePageOpen(false), []);

  useEffect(() => {
    const next = pruneContentSourceFilter(contentSourceFilter, groups);
    if (next === contentSourceFilter) return;
    setContentSourceFilter(next);
    if (!contentSourceFilter.personal && next.personal) {
      Alert.alert('来源已恢复为个人', '所选群已解散或你已退出。');
    }
  }, [groups, contentSourceFilter, Alert]);

  useEffect(() => {
    if (!token || (tab !== '日历' && tab !== '待办')) setSourcePageOpen(false);
  }, [tab, token]);

  useEffect(() => {
    if (sourcePageOpen && (editor || todoComposerOpen || bulkSelecting || todoBulkSelecting)) setSourcePageOpen(false);
  }, [bulkSelecting, editor, sourcePageOpen, todoBulkSelecting, todoComposerOpen]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (profileController.realNameModal || profileController.realNameWebVisible || legalPage !== null || mapVisible || consentPrompt !== null || deletePromptVisible) return false;
      if (editor) { setEditor(false); return true; }
      if (sourcePageOpen) { setSourcePageOpen(false); return true; }
      if (todoBulkSelecting) { if (!todoBulkDeleting) { setTodoBulkSelecting(false); setSelectedTodoIds(new Set()); } return true; }
      if (bulkSelecting) { if (!bulkDeleting) { setBulkSelecting(false); setSelectedEventIds(new Set()); } return true; }
      if (tab === '待办' && todoComposerOpen && !todoKeyboardVisible) { setTodoComposerOpen(false); return true; }
      if (showBack) {
        if (groupSubpage === '群详情') { leaveGroupDetail(); return true; }
        goBack();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [editor, setEditor, profileController.realNameModal, profileController.realNameWebVisible, legalPage, mapVisible, consentPrompt, deletePromptVisible, sourcePageOpen, showBack, groupSubpage, groupsController.closeGroup, bulkSelecting, bulkDeleting, todoComposerOpen, todoKeyboardVisible, todoBulkSelecting, todoBulkDeleting]);

  const windowDimensions = useWindowDimensions();
  const screenWidth = windowDimensions.width;
  const PRIMARY_TABS: ReadonlyArray<string> = ['日历', '待办', '群组', '我的'];
  const isSubpageRoute = !PRIMARY_TABS.includes(tab)
    || Boolean(profileSubpage || calendarSubpage || groupSubpage)
    || editor || sourcePageOpen;
  const selectableVisibleEvents = useMemo(() => visibleEvents.filter(event => event.source !== 'group'), [visibleEvents]);
  const allVisibleSelected = selectableVisibleEvents.length > 0 && selectableVisibleEvents.every(event => selectedEventIds.has(event.id));
  function toggleAllVisibleEvents() {
    if (bulkDeleting || !selectableVisibleEvents.length) return;
    setSelectedEventIds(current => { const next = new Set(current); selectableVisibleEvents.forEach(event => { if (allVisibleSelected) next.delete(event.id); else next.add(event.id); }); return next; });
  }

  function acceptConsentPrompt() {
    const prompt = consentPrompt;
    setConsentPrompt(null);
    if (prompt === 'map') {
      acceptMapConsent();
    } else if (prompt === 'realname') profileController.setRealNameModal(true);
  }

  function openPrivacyFromPrompt() {
    if (consentPrompt) setResumeConsentPrompt(consentPrompt);
    setConsentPrompt(null);
    setLegalPage('privacy');
  }

  function openLegalPage(page: LegalPage) {
    setConsentPrompt(null);
    setResumeConsentPrompt(null);
    setLegalPage(page);
  }

  function closeLegalPage() {
    setLegalPage(null);
    if (resumeConsentPrompt) {
      setConsentPrompt(resumeConsentPrompt);
      setResumeConsentPrompt(null);
    }
  }

  if (booting) return <><SafeAreaView style={styles.center}><ActivityIndicator color={accent} /></SafeAreaView>{announcementOverlay}</>;
  if (token && loadError && !account) return <><SafeAreaView style={styles.center}>
    <Text>暂时无法加载账号数据，请检查网络后重试。</Text>
    <Pressable style={[styles.primary, { marginTop: 16 }]} onPress={() => { void (async () => { try { await load(token); setLoadError(false); } catch (error) { if (error instanceof ApiError && error.isUnauthorized) { await clearLocalSession(); } else setLoadError(true); } })(); }}><Text style={styles.primaryText}>重试</Text></Pressable>
  </SafeAreaView>{announcementOverlay}</>;
  if (!token) return <><LoginScreen policyAccepted={policyAccepted} consentDeclined={consentDeclined}
    phone={phone} code={code} password={password} loginMode={loginMode} setPassword={setPassword} setLoginMode={setLoginMode} codeSending={codeSending} codeCooldown={codeCooldown} codeMessage={codeMessage}
    error={error} ageConfirmed={ageConfirmed} busy={busy} permissionsBusy={permissionsBusy}
    legalPage={legalPage}
    setPhone={setPhone} setCode={setCode} setError={setError} setCodeMessage={setCodeMessage} setLegalPage={setLegalPage}
    requestCode={requestCode} signIn={signIn} toggleAgeConfirmation={toggleAgeConfirmation}
    declinePrivacyConsent={declinePrivacyConsent} acceptPrivacyConsent={acceptPrivacyConsent} closeLegalPage={closeLegalPage} />{announcementOverlay}</>;

  const todoAvoidKeyboard = Platform.OS === 'ios' || (tab === '待办' && todoComposerOpen && todoComposerFocused);
  const statusBarOffset = Platform.OS === 'android' ? Math.max(insets.top, NativeStatusBar.currentHeight ?? 0) : 0;
  const RootSafeAreaView = Platform.OS === 'android' ? View : SafeAreaView;
  const routeKey = [tab, profileSubpage ?? '', calendarSubpage ?? '', groupSubpage ?? '', editor ? '日程编辑' : '', sourcePageOpen ? '来源选择' : ''].join('|');
  const groupPage = groupSubpage === '添加群组' ? <AddGroupScreen
      onBack={goBack}
      onCreate={() => navigateToRoute({ tab: '群组', groupSubpage: '创建群组' })}
      onJoin={() => navigateToRoute({ tab: '群组', groupSubpage: '加入群组' })}
    /> : groupSubpage === '创建群组' ? <CreateGroupScreen
      token={token}
      onBack={goBack}
      onCreate={groupsController.createGroup}
      onCreated={() => openDeepLink({ tab: '群组', groupSubpage: '群详情' })}
    /> : groupSubpage === '加入群组' ? <JoinGroupScreen
      initialCode={pendingGroupInviteCode}
      onBack={goBack}
      onJoin={(code, source) => groupsController.joinByCode(code, source)}
      onJoined={handleGroupJoined}
    /> : groupSubpage === '群详情' ? <GroupDetailScreen
      key={`${groupsController.selectedGroupId ?? 'group'}:${groupsController.focusRequestId}`}
      token={token}
      currentUserId={account?.id ?? null}
      userDataFetching={userDataFetching}
      controller={groupsController}
      onBack={leaveGroupDetail}
      onCloseFocusedDetail={dismissFocusedGroupDetail}
    /> : groupSubpage === '群通知' ? <GroupNotificationsScreen
      notifications={groupNotifications}
      groupEvents={groupEvents}
      refreshing={pullRefreshing}
      onRefresh={() => void refreshLists('personal')}
      onBack={goBack}
      onOpenGroup={openGroupDetail}
      onMarkRead={groupsController.readNotification}
      onMarkAllRead={groupsController.readAllNotifications}
    /> : <GroupListScreen
      groups={groups}
      invitations={groupInvitations}
      unreadNotifications={groupsController.unreadNotifications}
      refreshing={pullRefreshing}
      onRefresh={() => void refreshLists('personal')}
      onOpenGroup={openGroupDetail}
      onAddGroup={() => navigateToRoute({ tab: '群组', groupSubpage: '添加群组' })}
      onOpenNotifications={() => navigateToRoute({ tab: '群组', groupSubpage: '群通知' })}
      onAcceptInvitation={groupsController.acceptInvitation}
      onDeclineInvitation={groupsController.declineInvitation}
    />;
  const page = sourcePageOpen ? <SourceSelectionScreen
      groups={groups}
      value={contentSourceFilter}
      viewLabel={tab === '待办' ? '待办' : '日程'}
      itemCount={tab === '日历' ? visibleCalendarEvents.length : visibleTodos.length}
      onBack={closeSourceFilter}
      onChange={setContentSourceFilter}
    /> : tab === '日历' ? (editor ? <EventEditorScreen controller={eventController} token={token} load={load} requestMap={requestMap} systemCalendar={systemCalendar} testBuildTag={TEST_BUILD_TAG} statusBarOffset={statusBarOffset} /> : <CalendarScreen events={visibleCalendarEvents} currentItems={currentItems} eventSearchResults={eventSearchResults}
      todoSearchResults={todoSearchResults} groups={groups} sourceFilter={contentSourceFilter} onOpenSourceFilter={openSourceFilter}
      searchText={searchText} month={month} selected={selected}
      selectedEventIds={selectedEventIds} bulkSelecting={bulkSelecting} bulkDeleting={bulkDeleting}
      setSelected={setSelected} setMonth={setMonth} startEventSelection={startEventSelection}
      toggleEventSelection={toggleEventSelection} openEditor={handleOpenCalendarItem} openTodo={handleOpenTodo} refreshing={pullRefreshing} onRefresh={() => void refreshLists('calendar')} />) : tab === '统计' ? <StatisticsScreen events={events} todos={todos} refreshing={pullRefreshing} onRefresh={() => void refreshLists('personal')} /> : tab === '待办' ? <TodoScreen todos={visibleTodos} groups={groups} sourceFilter={contentSourceFilter} onOpenSourceFilter={openSourceFilter}
      todoBulkSelecting={todoBulkSelecting} todoBulkDeleting={todoBulkDeleting}
      selectedTodoIds={selectedTodoIds} startTodoSelection={startTodoSelection} toggleTodoSelection={toggleTodoSelection}
      openTodoEditor={handleOpenTodo} toggleTodo={handleToggleTodo} deleteTodo={handleDeleteTodo} refreshing={pullRefreshing} onRefresh={() => void refreshLists('personal')} /> : tab === '群组' ? groupPage : <>
      <ProfileContent
        page={profileSubpage}
        routeHeading={routeHeading}
        onBack={goBack}
        account={account}
        controller={profileController}
        navigateToRoute={navigateToRoute}
        onAvatarChoice={() => setAvatarChoiceOpen(true)}
        onRequestRealNameConsent={() => setConsentPrompt('realname')}
        onRequestDelete={requestAccountDeletion}
        onLogout={() => void logout()}
        onPasswordChanged={() => void handleCredentialChange('password-change')}
        systemCalendar={systemCalendar}
        taskBar={taskBar}
        events={events}
        todos={todos}
        pullRefreshing={pullRefreshing}
        refreshLists={refreshLists}
        sessionToken={sessionToken}
        checkAppUpdate={() => { void updateController.checkAppUpdate(); }}
        appUpdateBusy={updateController.appUpdateBusy}
        updateController={updateController}
      />
    </>;
  const topbar = !sourcePageOpen && tab !== '我的' && !editor && !(tab === '群组' && groupSubpage) ? <View style={styles.appHeader}>
    {tab === '日历' && <View style={styles.topbarSearchRow}><View style={[styles.searchBox, styles.topbarSearchBox]}><MaterialDesignIcons name="magnify" size={20} color={iconMuted} /><TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="搜索日程和待办" returnKeyType="search" style={styles.searchInput} />{!!searchQuery && <Pressable onPress={() => setSearchQuery('')} hitSlop={8}><MaterialDesignIcons name="close" size={20} color={iconMuted} /></Pressable>}</View><Pressable disabled={bulkSelecting} onPress={() => navigateToRoute({ tab: '统计' })} style={styles.topbarIconButton} accessibilityLabel="数据统计"><ToolbarGlyph name="stats" color={themeTokens.textSecondaryMid} /></Pressable></View>}
    {tab === '待办' && <View style={styles.todoHeader}><Text style={styles.todoHeaderTitle}>待办</Text></View>}
    {tab === '群组' && !groupSubpage && <View style={styles.todoHeader}>
      <Text style={styles.todoHeaderTitle}>群组</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Pressable onPress={() => navigateToRoute({ tab: '群组', groupSubpage: '群通知' })} style={styles.topbarIconButton} accessibilityRole="button" accessibilityLabel="群组通知">
          <MaterialDesignIcons name="bell-outline" size={23} color={themeTokens.textSecondaryMid} />
          {groupsController.unreadNotifications > 0 && <View style={{ position: 'absolute', top: 4, right: 3, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: danger, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: surface, fontSize: 9, fontWeight: '700' }}>{groupsController.unreadNotifications > 99 ? '99+' : groupsController.unreadNotifications}</Text>
          </View>}
        </Pressable>
        <Pressable onPress={() => navigateToRoute({ tab: '群组', groupSubpage: '添加群组' })} style={styles.topbarIconButton} accessibilityRole="button" accessibilityLabel="添加群组">
          <MaterialDesignIcons name="plus" size={25} color={themeTokens.textSecondaryMid} />
        </Pressable>
      </View>
    </View>}
    {tab === '统计' && <Pressable onPress={goBack} style={styles.statsBackButton}><MaterialDesignIcons name="chevron-left" size={26} color={inkStrong} /></Pressable>}
  </View> : null;
  const pageWithTopbar = <View style={{ flex: 1 }}>{topbar}{page}</View>;
  return <><RootSafeAreaView style={[styles.safe, Platform.OS === 'android' && { paddingTop: statusBarOffset, paddingBottom: tab === '待办' && todoComposerOpen && todoKeyboardVisible ? 0 : insets.bottom }]}><StatusBar style="dark" /><KeyboardAvoidingView style={{ flex: 1 }} behavior={todoAvoidKeyboard ? 'padding' : undefined} keyboardVerticalOffset={statusBarOffset}>
    <View style={{ flex: 1 }}>
    <PageTransition routeKey={routeKey} direction={transitionDirectionRef.current} screenWidth={screenWidth}>{pageWithTopbar}</PageTransition>
    {userDataFetching && !pullRefreshing && !editor && !todoComposerOpen && !sourcePageOpen && <View pointerEvents="none" accessibilityLabel="加载中" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(245,245,245,0.85)' }]}><ActivityIndicator color={accent} /></View>}
    {tab === '待办' && !todoComposerOpen && !sourcePageOpen && <Pressable onPress={() => setTodoComposerOpen(true)} accessibilityRole="button" accessibilityLabel="添加待办" style={[styles.todoFab, { bottom: 20 + insets.bottom + (todoKeyboardVisible ? 0 : 68) }]}><MaterialDesignIcons name="plus" size={28} color={surface} /></Pressable>}
    <AppModalHost
      legalPage={legalPage}
      onCloseLegal={closeLegalPage}
      consentPrompt={consentPrompt}
      onCloseConsent={() => setConsentPrompt(null)}
      onOpenPrivacy={openPrivacyFromPrompt}
      onAcceptConsent={acceptConsentPrompt}
      deletePromptVisible={deletePromptVisible}
      deleteBusy={deleteBusy}
      onCloseDelete={() => setDeletePromptVisible(false)}
      onConfirmDelete={() => void confirmAccountDeletion()}
      avatarChoiceOpen={avatarChoiceOpen}
      onCloseAvatarChoice={() => setAvatarChoiceOpen(false)}
      profileController={profileController}
      screenWidth={screenWidth}
      statusBarOffset={statusBarOffset}
    />
    <TodoComposerModal controller={todoController} token={token} requestMap={requestMap} systemCalendar={systemCalendar} />
    {!sourcePageOpen && tab === '待办' && todoBulkSelecting ? <View style={styles.bottomNav}>
      <Pressable disabled={todoBulkDeleting} onPress={cancelTodoSelection} accessibilityRole="button" style={styles.navItem}><MaterialDesignIcons name="close" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>取消</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !todos.length} onPress={toggleAllTodos} accessibilityRole="button" style={[styles.navItem, !todos.length && { opacity: 0.4 }]}><MaterialDesignIcons name="select-all" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>{selectedTodoIds.size === todos.length && todos.length > 0 ? '取消全选' : '全选'}</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !selectedTodoIds.size} onPress={confirmBulkCompleteTodos} accessibilityRole="button" accessibilityLabel="完成选中的待办" style={[styles.navItem, (todoBulkDeleting || !selectedTodoIds.size) && { opacity: 0.4 }]}><MaterialDesignIcons name="check-circle-outline" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>完成</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !selectedTodoIds.size} onPress={confirmBulkDeleteTodos} accessibilityRole="button" accessibilityLabel="删除选中的待办" style={[styles.navItem, (todoBulkDeleting || !selectedTodoIds.size) && { opacity: 0.4 }]}><DeleteGlyph /><Text style={[styles.navText, { color: danger }]}>{todoBulkDeleting ? '删除中…' : '删除'}</Text></Pressable>
    </View> : !sourcePageOpen && !(tab === '待办' && todoComposerOpen && todoKeyboardVisible) && (bulkSelecting ? <View style={styles.bottomNav}>
      <Pressable disabled={bulkDeleting} onPress={cancelEventSelection} accessibilityRole="button" style={styles.navItem}><MaterialDesignIcons name="close" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>取消</Text></Pressable>
      <Pressable disabled={bulkDeleting || !selectableVisibleEvents.length} onPress={toggleAllVisibleEvents} accessibilityRole="button" style={[styles.navItem, !selectableVisibleEvents.length && { opacity: 0.4 }]}><MaterialDesignIcons name="select-all" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>{allVisibleSelected ? '取消全选' : '全选当前'}</Text></Pressable>
      <Pressable disabled={bulkDeleting || !selectedEventIds.size} onPress={confirmBulkDelete} accessibilityRole="button" accessibilityLabel="删除选中的日程" style={[styles.navItem, (bulkDeleting || !selectedEventIds.size) && { opacity: 0.4 }]}><DeleteGlyph /><Text style={[styles.navText, { color: danger }]}>{bulkDeleting ? '删除中…' : '删除'}</Text></Pressable>
    </View> : !editor && !isSubpageRoute && !sourcePageOpen && <View style={styles.bottomNav}>{(['日历', '待办', '群组', '我的'] as const).map(name => <Pressable key={name} onPress={() => navigateTab(name)} style={styles.navItem} hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} pressRetentionOffset={{ top: 18, bottom: 18, left: 10, right: 10 }} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} accessibilityLabel={name === '日历' ? '首页' : name}><View style={styles.navIconFrame}><ToolbarGlyph name={name === '日历' ? 'home' : name === '待办' ? 'todo' : name === '群组' ? 'groups' : 'profile'} color={tab === name ? accent : iconMuted} /></View><Text style={[styles.navText, tab === name && styles.navActive]}>{name === '日历' ? '首页' : name}</Text></Pressable>)}</View>)}
    </View>
    </KeyboardAvoidingView>
  </RootSafeAreaView>{announcementOverlay}</>;
}
