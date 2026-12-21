import * as themeTokens from '../shared/styles/theme';
import { danger, iconMuted, inkStrong, surface } from '../shared/styles/theme';
import appConfig from '../../app.json';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, SafeAreaView, StatusBar as NativeStatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../shared/services/api';
import { useUserData } from './useUserData';
import { useAppNavigation } from './useAppNavigation';
import { parseDeepLink } from './deepLink';
import type { DeepLinkTarget } from './deepLink';
import { useTodoController } from '../features/todos/useTodoController';
import { TodoComposerModal } from '../features/todos/TodoComposerModal';
import { useEventController } from '../features/calendar/useEventController';
import { useSystemCalendar } from '../features/calendar/useSystemCalendar';
import { useReminderSync } from '../features/calendar/useReminderSync';
import { useWidgetSync } from '../features/widget/useWidgetSync';
import { useIncomingShare } from '../features/share/useIncomingShare';
import { useWidgetInteractions } from '../features/widget/useWidgetInteractions';
import { useProfileController } from '../features/profile/useProfileController';
import { ProfileContent } from '../features/profile/ProfileContent';
import { AppModalHost } from './AppModalHost';
import { useAppUpdateController } from '../features/updates/useAppUpdateController';
import { useAppDialog } from '../shared/components/AppDialog';
import { EventEditorScreen } from '../features/calendar/EventEditorScreen';
import { StatisticsScreen } from '../features/statistics/StatisticsScreen';
import { TodoScreen } from '../features/todos/TodoScreen';
import { CalendarScreen } from '../features/calendar/CalendarScreen';
import { LoginScreen } from '../features/auth/LoginScreen';
import type { LegalPage } from '../features/auth/legalPages';
import { dateFromKey, dateKey } from '../features/calendar/schedule';
import { accent } from '../shared/styles/theme';
import { styles } from '../shared/styles/appStyles';
import { useTaskBar } from '../features/taskbar/useTaskBar';
import { useMapConsent } from '../features/maps/useMapConsent';
import type { MapEntry } from '../features/maps/mapConsent';
import type { SharedImage } from '../shared/domain/sharedImage';
import { useCalendarSearch } from '../features/calendar/useCalendarSearch';
import { useTokenState } from './useTokenState';
import { useAppSession } from './useAppSession';
import { useAccountDeletion } from './useAccountDeletion';
import { removeSessionToken } from '../shared/services/sessionStorage';

type DraftKind = 'event' | 'todo';
const APP_VERSION = appConfig.expo.version;
const APP_VERSION_CODE = appConfig.expo.android.versionCode;
const TEST_BUILD_TAG = (process.env.EXPO_PUBLIC_TEST_BUILD_TAG || '').trim();

function ToolbarGlyph({ name, color = inkStrong }: { name: 'history' | 'new' | 'home' | 'stats' | 'todo' | 'profile'; color?: string }) {
  const names = { history: 'menu', new: 'square-edit-outline', home: 'home-outline', stats: 'chart-bar', todo: 'format-list-checkbox', profile: 'account-outline' } as const;
  return <MaterialDesignIcons name={names[name]} size={23} color={color} />;
}

function DeleteGlyph({ color = danger }: { color?: string }) {
  return <MaterialDesignIcons name="delete-outline" size={23} color={color} />;
}

export function AppContent({ onSessionCleared, skipSessionRestore }: { onSessionCleared: (skipRestore: boolean) => void; skipSessionRestore: boolean }) {
  const Alert = useAppDialog();
  const insets = useSafeAreaInsets();
  const { token, sessionToken, setToken, currentToken, sessionGeneration } = useTokenState();
  const { events, todos, account, setAccount, load, clear, fetching: userDataFetching } = useUserData(token);
  useWidgetInteractions(token, account?.id ?? null, load);
  const systemCalendar = useSystemCalendar(events, todos, account?.id ?? null);
  useReminderSync(events, token, account?.id ?? null);
  useWidgetSync(events, todos, account?.id ?? null);
  const mapConsent = useMapConsent();
  const taskBar = useTaskBar({ token, userId: account?.id, events, todos, reload: load });
  const taskBarShutdownRef = useRef<() => Promise<void>>(async () => {});
  taskBarShutdownRef.current = taskBar.shutdown;
  const resetNavigationRef = useRef<() => void>(() => {});
  const [selected, setSelected] = useState(new Date());
  const [month, setMonth] = useState(new Date());
  const [avatarChoiceOpen, setAvatarChoiceOpen] = useState(false);
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const pullInFlight = useRef(false);

  const todoController = useTodoController(token, todos, load);
  const { todoComposerOpen, setTodoComposerOpen, todoKeyboardVisible, todoComposerFocused, setTodoMapOpen, addSharedAttachment: addTodoSharedAttachment, todoBulkSelecting, setTodoBulkSelecting, selectedTodoIds, setSelectedTodoIds, todoBulkDeleting, openDraftTodo, openTodoEditor, toggleTodo, deleteTodo, startTodoSelection, toggleTodoSelection, cancelTodoSelection, toggleAllTodos, confirmBulkDeleteTodos, confirmBulkCompleteTodos } = todoController;
  const eventController = useEventController(token, events, selected, load);
  const { bulkSelecting, setBulkSelecting, selectedEventIds, setSelectedEventIds, bulkDeleting, editor, setEditor, title, setPlaceSearchOpen, mapVisible, setMapVisible, addSharedAttachment: addEventSharedAttachment, startEventSelection, toggleEventSelection, cancelEventSelection, confirmBulkDelete, openEditor, openDraftEditor } = eventController;
  const { tab, profileSubpage, calendarSubpage, title: routeHeading, showBack, navigateToRoute, navigateTab, openDeepLink, goBack, resetNavigation } = useAppNavigation(
    () => { setTodoComposerOpen(false); setTodoBulkSelecting(false); setSelectedTodoIds(new Set()); Keyboard.dismiss(); },
  );
  resetNavigationRef.current = resetNavigation;

  const session = useAppSession({
    token, setToken, currentToken, sessionGeneration, load, clear, mapConsent,
    taskBarShutdownRef, resetNavigationRef, onSessionCleared, skipSessionRestore,
  });
  const { booting, permissionsBusy, loadError, setLoadError, policyAccepted, consentDeclined, ageConfirmed, setAgeConfirmed, legalPage, setLegalPage, phone, code, password, loginMode, setPassword, setLoginMode, setPhone, setCode, setError, setCodeMessage, requestCode, signIn, busy, codeSending, codeCooldown, codeMessage, error, toggleAgeConfirmation, clearLocalSession, handleCredentialChange, logout, declinePrivacyConsent, acceptPrivacyConsent } = session;
  const updateController = useAppUpdateController({ booting, policyAccepted, ageConfirmed, legalPageOpen: legalPage !== null, version: APP_VERSION, versionCode: APP_VERSION_CODE });
  const [consentPrompt, setConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [resumeConsentPrompt, setResumeConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [mapEntry, setMapEntry] = useState<MapEntry>('calendar-picker');
  const profileController = useProfileController(token, account, setAccount, profileSubpage, handleCredentialChange);
  const { deletePromptVisible, deleteBusy, requestAccountDeletion, setDeletePromptVisible, confirmAccountDeletion } = useAccountDeletion({ token, clearLocalSession, setAgeConfirmed });
  const { searchQuery, setSearchQuery, currentItems, eventSearchResults, todoSearchResults, searchText, visibleEvents } = useCalendarSearch(events, todos, selected);

  const refreshLists = useCallback(async (scope: 'personal' | 'calendar') => {
    if (!token || pullInFlight.current || userDataFetching) return;
    pullInFlight.current = true;
    setPullRefreshing(true);
    try {
      await load(token);
    } catch {
      Alert.alert('刷新失败', '请检查网络后重试');
    } finally {
      pullInFlight.current = false;
      setPullRefreshing(false);
    }
  }, [Alert, token, userDataFetching, load]);

  function handleIncomingShare(kind: DraftKind, shared: SharedImage) {
    if (!token) return;
    navigateToRoute({ tab: kind === 'event' ? '日历' : '待办' });
    if (kind === 'event') { openDraftEditor(); addEventSharedAttachment(shared); }
    else { openDraftTodo(); addTodoSharedAttachment(shared); }
  }
  useIncomingShare({
    token,
    onEvent: shared => { void handleIncomingShare('event', shared); },
    onTodo: shared => { void handleIncomingShare('todo', shared); },
  });

  const [pendingDeepLink, setPendingDeepLink] = useState<DeepLinkTarget | null>(null);
  useEffect(() => {
    let active = true;
    const handleUrl = (url: string | null | undefined) => {
      if (!active) return;
      const target = parseDeepLink(url);
      if (target) setPendingDeepLink(target);
    };
    void Linking.getInitialURL().then(handleUrl).catch(() => undefined);
    const subscription = Linking.addEventListener('url', event => handleUrl(event.url));
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (!pendingDeepLink || !token || account?.id == null) return;
    const target = pendingDeepLink;
    const focus = target.focus;
    setPendingDeepLink(null);
    const applyDate = (value: string | Date | null) => {
      const date = value instanceof Date ? value : value ? dateFromKey(value) : null;
      if (!date || !Number.isFinite(date.getTime())) return;
      if (typeof value === 'string' && dateKey(date) !== value) return;
      setSelected(date);
      setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    };
    applyDate(target.date);
    setEditor(false);
    setTodoComposerOpen(false);
    setTodoBulkSelecting(false);
    setSelectedTodoIds(new Set());
    setBulkSelecting(false);
    setSelectedEventIds(new Set());

    if (focus?.kind === 'event') {
      if (focus.source === 'personal') {
        const event = events.find(item => item.id === focus.id);
        if (event) {
          applyDate(new Date(event.start_at));
          openDeepLink({ tab: '日历' });
          openEditor(event);
          return;
        }
      }
    } else if (focus?.kind === 'todo') {
      if (focus.source === 'personal') {
        const todo = todos.find(item => item.id === focus.id);
        openDeepLink({ tab: '待办' });
        if (todo) openTodoEditor(todo);
        return;
      }
    }
    openDeepLink(target.route);
  }, [pendingDeepLink, token, account?.id, events, todos, openDeepLink, openEditor, openTodoEditor]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (editor || profileController.realNameModal || profileController.realNameWebVisible || legalPage !== null || mapVisible || consentPrompt !== null || deletePromptVisible) return false;
      if (todoBulkSelecting) { if (!todoBulkDeleting) { setTodoBulkSelecting(false); setSelectedTodoIds(new Set()); } return true; }
      if (bulkSelecting) { if (!bulkDeleting) { setBulkSelecting(false); setSelectedEventIds(new Set()); } return true; }
      if (tab === '待办' && todoComposerOpen && !todoKeyboardVisible) { setTodoComposerOpen(false); return true; }
      if (showBack) { goBack(); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [editor, profileController.realNameModal, profileController.realNameWebVisible, legalPage, mapVisible, consentPrompt, deletePromptVisible, showBack, bulkSelecting, bulkDeleting, todoComposerOpen, todoKeyboardVisible, todoBulkSelecting, todoBulkDeleting]);

  const windowDimensions = useWindowDimensions();
  const screenWidth = windowDimensions.width;
  const PRIMARY_TABS: ReadonlyArray<string> = ['日历', '待办', '我的'];
  const isSubpageRoute = !PRIMARY_TABS.includes(tab)
    || Boolean(profileSubpage || calendarSubpage)
    || editor;
  const routeKey = [tab, profileSubpage ?? '', calendarSubpage ?? '', editor ? '日程编辑' : ''].join('|');
  const allVisibleSelected = visibleEvents.length > 0 && visibleEvents.every(event => selectedEventIds.has(event.id));
  function toggleAllVisibleEvents() {
    if (bulkDeleting || !visibleEvents.length) return;
    setSelectedEventIds(current => { const next = new Set(current); visibleEvents.forEach(event => { if (allVisibleSelected) next.delete(event.id); else next.add(event.id); }); return next; });
  }

  async function requestMap(entry: MapEntry) {
    const decision = await mapConsent.request(entry);
    if (decision.action === 'open') {
      if (entry === 'calendar-picker') setMapVisible(true);
      else if (entry === 'calendar-search') setPlaceSearchOpen(true);
      else setTodoMapOpen(true);
      return;
    }
    setMapEntry(entry);
    setConsentPrompt('map');
  }

  function acceptConsentPrompt() {
    const prompt = consentPrompt;
    setConsentPrompt(null);
    if (prompt === 'map') {
      void mapConsent.accept().then(() => {
        if (mapEntry === 'calendar-picker') eventController.setMapVisible(true);
        else if (mapEntry === 'calendar-search') eventController.setPlaceSearchOpen(true);
        else todoController.setTodoMapOpen(true);
      });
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

  if (booting) return <SafeAreaView style={styles.center}><ActivityIndicator color={accent} /></SafeAreaView>;
  if (token && loadError && !account) return <SafeAreaView style={styles.center}>
    <Text>暂时无法加载账号数据，请检查网络后重试。</Text>
    <Pressable style={[styles.primary, { marginTop: 16 }]} onPress={() => { void (async () => { try { await load(token); setLoadError(false); } catch (error) { if (error instanceof ApiError && error.isUnauthorized) { await removeSessionToken(); setToken(null); setLoadError(false); } else setLoadError(true); } })(); }}><Text style={styles.primaryText}>重试</Text></Pressable>
  </SafeAreaView>;
  if (!token) return <LoginScreen policyAccepted={policyAccepted} consentDeclined={consentDeclined}
    phone={phone} code={code} password={password} loginMode={loginMode} setPassword={setPassword} setLoginMode={setLoginMode} codeSending={codeSending} codeCooldown={codeCooldown} codeMessage={codeMessage}
    error={error} ageConfirmed={ageConfirmed} busy={busy} permissionsBusy={permissionsBusy}
    legalPage={legalPage}
    setPhone={setPhone} setCode={setCode} setError={setError} setCodeMessage={setCodeMessage} setLegalPage={setLegalPage}
    requestCode={requestCode} signIn={signIn} toggleAgeConfirmation={toggleAgeConfirmation}
    declinePrivacyConsent={declinePrivacyConsent} acceptPrivacyConsent={acceptPrivacyConsent} closeLegalPage={closeLegalPage} />;

  const todoAvoidKeyboard = Platform.OS === 'ios' || (tab === '待办' && todoComposerOpen && todoComposerFocused);
  const statusBarOffset = Platform.OS === 'android' ? Math.max(insets.top, NativeStatusBar.currentHeight ?? 0) : 0;
  const RootSafeAreaView = Platform.OS === 'android' ? View : SafeAreaView;
  return <RootSafeAreaView style={[styles.safe, Platform.OS === 'android' && { paddingTop: statusBarOffset, paddingBottom: tab === '待办' && todoComposerOpen && todoKeyboardVisible ? 0 : insets.bottom }]}><StatusBar style="dark" /><KeyboardAvoidingView style={{ flex: 1 }} behavior={todoAvoidKeyboard ? 'padding' : undefined} keyboardVerticalOffset={statusBarOffset}>{tab !== '我的' && !editor && <View style={styles.appHeader}>
    {tab === '日历' && <View style={styles.topbarSearchRow}><View style={[styles.searchBox, styles.topbarSearchBox]}><MaterialDesignIcons name="magnify" size={20} color={iconMuted} /><TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="搜索日程和待办" returnKeyType="search" style={styles.searchInput} />{!!searchQuery && <Pressable onPress={() => setSearchQuery('')} hitSlop={8}><MaterialDesignIcons name="close" size={20} color={iconMuted} /></Pressable>}</View><Pressable disabled={bulkSelecting} onPress={() => navigateToRoute({ tab: '统计' })} style={styles.topbarIconButton} accessibilityLabel="数据统计"><ToolbarGlyph name="stats" color={themeTokens.textSecondaryMid} /></Pressable></View>}
    {tab === '待办' && <View style={styles.todoHeader}><Text style={styles.todoHeaderTitle}>待办</Text></View>}
    {tab === '统计' && <Pressable onPress={goBack} style={styles.statsBackButton}><MaterialDesignIcons name="chevron-left" size={26} color={inkStrong} /></Pressable>}
  </View>}
    <View style={{ flex: 1 }}>
    {tab === '日历' ? (editor ? <EventEditorScreen controller={eventController} token={token} load={load} requestMap={requestMap} systemCalendar={systemCalendar} testBuildTag={TEST_BUILD_TAG} statusBarOffset={statusBarOffset} /> : <CalendarScreen events={events} currentItems={currentItems} eventSearchResults={eventSearchResults}
      todoSearchResults={todoSearchResults} searchText={searchText} month={month} selected={selected}
      selectedEventIds={selectedEventIds} bulkSelecting={bulkSelecting} bulkDeleting={bulkDeleting}
      setSelected={setSelected} setMonth={setMonth} startEventSelection={startEventSelection}
      toggleEventSelection={toggleEventSelection} openEditor={openEditor} refreshing={pullRefreshing} onRefresh={() => void refreshLists('calendar')} />) : tab === '统计' ? <StatisticsScreen events={events} todos={todos} refreshing={pullRefreshing} onRefresh={() => void refreshLists('personal')} /> : tab === '待办' ? <TodoScreen todos={todos} todoBulkSelecting={todoBulkSelecting} todoBulkDeleting={todoBulkDeleting}
      selectedTodoIds={selectedTodoIds} startTodoSelection={startTodoSelection} toggleTodoSelection={toggleTodoSelection}
      openTodoEditor={openTodoEditor} toggleTodo={toggleTodo} deleteTodo={deleteTodo} refreshing={pullRefreshing} onRefresh={() => void refreshLists('personal')} /> : <>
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
        checkAppUpdate={updateController.checkAppUpdate}
        appUpdateBusy={updateController.appUpdateBusy}
      />
    </>}
    {userDataFetching && !pullRefreshing && !editor && !todoComposerOpen && <View pointerEvents="none" accessibilityLabel="加载中" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(245,245,245,0.85)' }]}><ActivityIndicator color={accent} /></View>}
    {tab === '待办' && !todoComposerOpen && <Pressable onPress={() => setTodoComposerOpen(true)} accessibilityRole="button" accessibilityLabel="添加待办" style={[styles.todoFab, { bottom: 20 + insets.bottom + (todoKeyboardVisible ? 0 : 68) }]}><MaterialDesignIcons name="plus" size={28} color={surface} /></Pressable>}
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
      update={updateController}
      screenWidth={screenWidth}
      statusBarOffset={statusBarOffset}
    />
    <TodoComposerModal controller={todoController} token={token} requestMap={requestMap} systemCalendar={systemCalendar} />
    {tab === '待办' && todoBulkSelecting ? <View style={styles.bottomNav}>
      <Pressable disabled={todoBulkDeleting} onPress={cancelTodoSelection} accessibilityRole="button" style={styles.navItem}><MaterialDesignIcons name="close" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>取消</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !todos.length} onPress={toggleAllTodos} accessibilityRole="button" style={[styles.navItem, !todos.length && { opacity: 0.4 }]}><MaterialDesignIcons name="select-all" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>{selectedTodoIds.size === todos.length && todos.length > 0 ? '取消全选' : '全选'}</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !selectedTodoIds.size} onPress={confirmBulkCompleteTodos} accessibilityRole="button" accessibilityLabel="完成选中的待办" style={[styles.navItem, (todoBulkDeleting || !selectedTodoIds.size) && { opacity: 0.4 }]}><MaterialDesignIcons name="check-circle-outline" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>完成</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !selectedTodoIds.size} onPress={confirmBulkDeleteTodos} accessibilityRole="button" accessibilityLabel="删除选中的待办" style={[styles.navItem, (todoBulkDeleting || !selectedTodoIds.size) && { opacity: 0.4 }]}><DeleteGlyph /><Text style={[styles.navText, { color: danger }]}>{todoBulkDeleting ? '删除中…' : '删除'}</Text></Pressable>
    </View> : !(tab === '待办' && todoComposerOpen && todoKeyboardVisible) && (bulkSelecting ? <View style={styles.bottomNav}>
      <Pressable disabled={bulkDeleting} onPress={cancelEventSelection} accessibilityRole="button" style={styles.navItem}><MaterialDesignIcons name="close" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>取消</Text></Pressable>
      <Pressable disabled={bulkDeleting || !visibleEvents.length} onPress={toggleAllVisibleEvents} accessibilityRole="button" style={[styles.navItem, !visibleEvents.length && { opacity: 0.4 }]}><MaterialDesignIcons name="select-all" size={23} color={themeTokens.textLabelMuted} /><Text style={styles.navText}>{allVisibleSelected ? '取消全选' : '全选当前'}</Text></Pressable>
      <Pressable disabled={bulkDeleting || !selectedEventIds.size} onPress={confirmBulkDelete} accessibilityRole="button" accessibilityLabel="删除选中的日程" style={[styles.navItem, (bulkDeleting || !selectedEventIds.size) && { opacity: 0.4 }]}><DeleteGlyph /><Text style={[styles.navText, { color: danger }]}>{bulkDeleting ? '删除中…' : '删除'}</Text></Pressable>
    </View> : !editor && !isSubpageRoute && <View style={styles.bottomNav}>{(['日历', '待办', '我的'] as const).map(name => <Pressable key={name} onPress={() => navigateTab(name)} style={styles.navItem} hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} pressRetentionOffset={{ top: 18, bottom: 18, left: 10, right: 10 }} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} accessibilityLabel={name === '日历' ? '首页' : name}><View style={styles.navIconFrame}><ToolbarGlyph name={name === '日历' ? 'home' : name === '待办' ? 'todo' : 'profile'} color={tab === name ? accent : iconMuted} /></View><Text style={[styles.navText, tab === name && styles.navActive]}>{name === '日历' ? '首页' : name}</Text></Pressable>)}</View>)}
    </View>
    </KeyboardAvoidingView>
  </RootSafeAreaView>;
}
