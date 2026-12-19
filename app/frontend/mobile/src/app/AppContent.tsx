import AsyncStorage from '@react-native-async-storage/async-storage';
import appConfig from '../../app.json';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, SafeAreaView, ScrollView, StatusBar as NativeStatusBar, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { MaterialDesignIcons } from '@react-native-vector-icons/material-design-icons';
import { LegalWebView } from '../shared/components/LegalWebView';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, setUnauthorizedHandler } from '../shared/services/api';
import { deleteAccount, revokeSession } from '../features/profile/account';
import type { AccountProfile, EventItem, Recurrence, TodoItem } from '../shared/models/api';
import { useUserData } from './useUserData';
import { useChatController } from '../features/chat/useChatController';
import { useAppNavigation } from './useAppNavigation';
import { parseDeepLink } from './deepLink';
import type { DeepLinkTarget } from './deepLink';
import { useTodoController } from '../features/todos/useTodoController';
import { useEventController } from '../features/calendar/useEventController';
import { useSystemCalendar } from '../features/calendar/useSystemCalendar';
import { useIncomingShare } from '../features/share/useIncomingShare';
import { useWidgetInteractions } from '../features/widget/useWidgetInteractions';
import { pinWidget } from '../features/widget/pinWidget';
import { useProfileController } from '../features/profile/useProfileController';
import { RealNameDialogs } from '../features/profile/RealNameDialogs';
import { useLoginController } from '../features/auth/useLoginController';
import { useAppUpdateController } from '../features/updates/useAppUpdateController';
import { updateSupported } from '../features/updates/softwareUpdateModule';
import type { ProfileSubpage } from './useAppNavigation';
import { useAppDialog } from '../shared/components/AppDialog';
import { KeyboardAwareScrollView } from '../shared/components/KeyboardAwareScrollView';
import { AttachmentField } from '../shared/components/AttachmentField';
import { PageTransition } from '../shared/components/PageTransition';
import { getSessionToken, removeSessionToken } from '../shared/services/sessionStorage';
import { acceptPrivacyConsentOnServer, flushPendingConsent } from '../features/auth/consent';
import { credentialChangeNotice, shouldEndSession } from '../shared/domain/credentials';
import { ATTACHMENT_MAX_COUNT } from '../shared/domain/attachments';
import type { CredentialChangeEvent } from '../shared/domain/credentials';
import { clearPersistedSession } from '../shared/services/sessionCleanup';
import MapPicker, { PickedPlace } from '../shared/components/MapPicker';
import PlaceSearch, { PlaceResult } from '../shared/components/PlaceSearch';
import { StatisticsScreen } from '../features/statistics/StatisticsScreen';
import { DateTimePickerSheet } from '../shared/components/DateTimePickerSheet';
import { PrivacyDisclosureScreen } from '../features/auth/PrivacyDisclosureScreen';
import { SoftwareUpdate } from '../features/updates/SoftwareUpdate';
import { pauseUpdate } from '../features/updates/softwareUpdateModule';
import { boundDownloadStatus } from '../features/updates/updateBinding';
import { DefaultAvatar, InfoRow, NavRow, NicknamePage, PersonalProfilePage, RealNamePage } from '../features/profile/ProfilePages';
import { UserAvatar } from '../shared/components/UserAvatar';
import { AvatarPage } from '../features/profile/AvatarPage';
import { JoinTenantPage } from '../features/tenants/JoinTenantPage';
import { OrganizationPage } from '../features/organizations/OrganizationPage';
import { useOrganizationCalendar } from '../features/organizations/useOrganizationCalendar';
import { hiddenOrganizationsKey, visibleOrganizationContent } from '../features/organizations/organizationCalendar';
import { useTaskBar } from '../features/taskbar/useTaskBar';
import { TaskBarSettingsScreen } from '../features/taskbar/TaskBarSettingsScreen';
import { TaskBarHelpScreen } from '../features/taskbar/TaskBarHelpScreen';
import { useMapConsent } from '../features/maps/useMapConsent';
import { MAP_CONSENT_KEY } from '../features/maps/mapConsent';
import type { MapEntry } from '../features/maps/mapConsent';
import { EVENT_NOTES_MAX_LENGTH } from '../shared/domain/limits';
import type { OrganizationTodo } from '../features/organizations/organizationCalendar';
import { PersonalPasswordPage } from '../features/security/PersonalPasswordPage';
import { ChatScreen } from '../features/chat/ChatScreen';
import { ImageDraftScreen } from '../features/chat/ImageDraftScreen';
import type { DraftKind } from '../features/chat/ImageDraftScreen';
import { useImageRecognition } from '../features/chat/useImageRecognition';
import { ImageDraftChoice } from '../features/chat/ImageDraftChoice';
import { recognizeSharedImage } from '../features/chat/imageRecognition';
import { pickRecognitionPrefill } from '../shared/domain/recognitionDraft';
import type { SharedImage } from '../shared/domain/sharedImage';
import { TodoScreen } from '../features/todos/TodoScreen';
import { CalendarScreen } from '../features/calendar/CalendarScreen';
import { LoginScreen } from '../features/auth/LoginScreen';
import type { LegalPage } from '../features/auth/LoginScreen';
import { addDays, addPeriod, dateFromKey, dateKey, formatChineseDate, getOccurrences, isOccurrence } from '../features/calendar/schedule';
import { formatTodoDue } from '../features/todos/todo';
import { accent, ink, muted, success } from '../shared/styles/theme';
import { styles } from '../shared/styles/appStyles';

/** 输入防抖：避免每次按键都对全量数据过滤排序。 */
function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
const APP_VERSION = appConfig.expo.version;
const APP_VERSION_CODE = appConfig.expo.android.versionCode;
const TEST_BUILD_TAG = (process.env.EXPO_PUBLIC_TEST_BUILD_TAG || '').trim();
// 与 Java 待办服务的标题长度限制保持一致。
const TODO_TITLE_MAX_LENGTH = 300;
const LEGAL_CONSENT_KEY = 'chronoflow-legal-consent-v1';
const CHILD_PRIVACY_CONSENT_KEY = 'chronoflow-child-privacy-consent-v1';
const AGE_GROUP_KEY = 'chronoflow-age-group-v1';
// 首次授权流程变更后，请用户重新确认隐私说明。
const LEGAL_POLICY_VERSION = '1.0';
const PRIVACY_POLICY_URL = 'https://chronocloud.top/privacy.html';
const USER_TERMS_URL = 'https://chronocloud.top/terms.html';
const CHILD_PRIVACY_URL = 'https://chronocloud.top/children.html';
// 纪灵（AI 对话）开关。生成合成类算法备案完成前保持关闭，
// 相关入口展示「敬请期待」。
// 开放时同时在构建环境设 EXPO_PUBLIC_AI_CHAT_ENABLED=true，
// 并在后端设 AI_CHAT_ENABLED=true，两边必须一致。
const AI_CHAT_ENABLED = (process.env.EXPO_PUBLIC_AI_CHAT_ENABLED || '').trim().toLowerCase() === 'true';
const MIIT_QUERY_URL = 'https://beian.miit.gov.cn/';
// APP 备案号与包名绑定。包名变更后，旧备案号（曾用于 com.chronoflow.app）不再作为回退值；
// 未通过 EXPO_PUBLIC_APP_FILING_NUMBER 配置并核实对应新包名的备案号前，展示“待完成备案”。
const APP_FILING_NUMBER = (process.env.EXPO_PUBLIC_APP_FILING_NUMBER || '').trim();
const LEGAL_PAGE_URLS: Record<LegalPage, string> = { privacy: PRIVACY_POLICY_URL, terms: USER_TERMS_URL, childPrivacy: CHILD_PRIVACY_URL, filing: MIIT_QUERY_URL };
const LEGAL_PAGE_TITLES: Record<LegalPage, string> = { privacy: '隐私政策', terms: '用户协议', childPrivacy: '儿童隐私保护规则', filing: '工信部备案查询' };

function ToolbarGlyph({ name, color = '#242424' }: { name: 'history' | 'new' | 'home' | 'stats' | 'todo' | 'organization' | 'chat' | 'profile'; color?: string }) {
  const names = { history: 'menu', new: 'square-edit-outline', home: 'home-outline', stats: 'chart-bar', todo: 'format-list-checkbox', organization: 'account-group-outline', chat: 'message-outline', profile: 'account-outline' } as const;
  return <MaterialDesignIcons name={names[name]} size={23} color={color} />;
}

function MapGlyph() {
  return <MaterialDesignIcons name="map-search-outline" size={26} color="#444444" />;
}

function RecognitionBanner() {
  return <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: '#ffffff' }}>
    <ActivityIndicator size="small" color={accent} />
    <Text style={{ flex: 1, marginLeft: 8, color: muted, fontSize: 12, lineHeight: 18 }}>正在识别截图内容，完成后会自动预填，请核对后保存</Text>
  </View>;
}

function DeleteGlyph({ color = '#c93b32' }: { color?: string }) {
  return <MaterialDesignIcons name="delete-outline" size={23} color={color} />;
}

export function AppContent({ onSessionCleared, skipSessionRestore }: { onSessionCleared: (skipRestore: boolean) => void; skipSessionRestore: boolean }) {
  const Alert = useAppDialog();
  const insets = useSafeAreaInsets();
  const [token, setTokenState] = useState<string | null>(null);
  const currentToken = useRef<string | null>(null);
  const sessionGeneration = useRef(0);
  function setToken(value: string | null) {
    currentToken.current = value;
    setTokenState(value);
  }
  // 加入租户页需要真实 token 字符串；未登录时不可进入该页。
  const sessionToken = token ?? '';
  const [booting, setBooting] = useState(true);
  const [permissionsBusy, setPermissionsBusy] = useState(false);
  const permissionsRequesting = useRef(false);
  const [loadError, setLoadError] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [consentDeclined, setConsentDeclined] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPage | null>(null);
  const { updateInfo, downloadStatus, updateVisible, setUpdateVisible, appUpdateBusy, checkAppUpdate, downloadAppUpdate, installAppUpdate } = useAppUpdateController({ booting, policyAccepted, ageConfirmed, legalPageOpen: legalPage !== null, version: APP_VERSION, versionCode: APP_VERSION_CODE });
  const [consentPrompt, setConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [resumeConsentPrompt, setResumeConsentPrompt] = useState<'map' | 'realname' | null>(null);
  const [deletePromptVisible, setDeletePromptVisible] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const { events, todos, account, setAccount, load, clear } = useUserData(token);
  useWidgetInteractions(token, account?.id ?? null, load);
  const systemCalendar = useSystemCalendar(events, account?.id ?? null);
  const organizationCalendar = useOrganizationCalendar(token, account?.id);
  const taskBarOrganizationItems = useMemo(
    () => visibleOrganizationContent(organizationCalendar.items, new Set(organizationCalendar.hidden)),
    [organizationCalendar.hidden, organizationCalendar.items],
  );
  // 任务条上完成的组织待办必须同时刷新组织数据，否则本地快照会把刚完成的条目又送回来。
  const reloadTaskBarData = useCallback(async (activeToken: string) => {
    await Promise.all([load(activeToken), organizationCalendar.refresh()]);
  }, [load, organizationCalendar.refresh]);
  const taskBar = useTaskBar({
    token,
    userId: account?.id,
    events,
    todos,
    organizationItems: taskBarOrganizationItems,
    reload: reloadTaskBarData,
  });
  // 会话失效回调只注册一次；用 ref 拿到当前登录态对应的 shutdown，避免旧闭包里
  // token/userId 为空而漏掉待提交勾选和账号开关清理。
  const taskBarShutdownRef = useRef(taskBar.shutdown);
  useEffect(() => { taskBarShutdownRef.current = taskBar.shutdown; }, [taskBar.shutdown]);
  // 日历与待办的所有地图 / 搜索入口共用一个同意状态（见 features/maps）。
  const mapConsent = useMapConsent();
  const [mapEntry, setMapEntry] = useState<MapEntry>('calendar-picker');
  const { phone, setPhone, code, setCode, busy, setBusy, codeSending, setCodeSending, codeCooldown, setCodeCooldown, codeMessage, setCodeMessage, error, setError, requestCode, signIn } = useLoginController({ token, setToken, setLoadError, policyAccepted, ageConfirmed, setConsentDeclined, load, legalPolicyVersion: LEGAL_POLICY_VERSION, sessionGeneration });
  const { newTodo, setNewTodo, todoComposerOpen, setTodoComposerOpen, todoKeyboardVisible, todoAdding, todoComposerFocused, setTodoComposerFocused, todoInputRef, todoDueAt, setTodoDueAt, todoPlace, setTodoPlace, todoDatePickerOpen, setTodoDatePickerOpen, todoDateDraft, setTodoDateDraft, todoMapOpen, setTodoMapOpen, editingTodo, attachments: todoAttachments, attachmentBusy: todoAttachmentBusy, attachmentProgress: todoAttachmentProgress, addAttachments: addTodoAttachments, addSharedAttachment: addTodoSharedAttachment, removeAttachment: removeTodoAttachment, todoBulkSelecting, setTodoBulkSelecting, selectedTodoIds, setSelectedTodoIds, todoBulkDeleting, addTodo, closeTodoComposer, openNewTodoComposer, openDraftTodo, applyDraftTodoRecognition, openTodoEditor, toggleTodo, deleteTodo, startTodoSelection, toggleTodoSelection, cancelTodoSelection, toggleAllTodos, confirmBulkDeleteTodos, confirmBulkCompleteTodos } = useTodoController(token, todos, load);
  const [selected, setSelected] = useState(new Date()); const [month, setMonth] = useState(new Date());
  const { bulkSelecting, setBulkSelecting, selectedEventIds, setSelectedEventIds, bulkDeleting, setBulkDeleting, editor, setEditor, editing, setEditing, eventSaving, setEventSaving, title, setTitle, startAt, setStartAt, notes, setNotes, pickerTarget, setPickerTarget, pickerValue, setPickerValue, place, setPlace, placeText, setPlaceText, placeResults, setPlaceResults, placeSearchOpen, setPlaceSearchOpen, placeSearchError, setPlaceSearchError, placeSearching, setPlaceSearching, placeSearchComplete, setPlaceSearchComplete, manualAddress, setManualAddress, mapVisible, setMapVisible, repeat, setRepeat, repeatEvery, setRepeatEvery, repeatUnit, setRepeatUnit, endType, setEndType, endValue, setEndValue, reminderOn, setReminderOn, reminderAhead, setReminderAhead, reminderMinutes, setReminderMinutes, attachments: eventAttachments, attachmentBusy: eventAttachmentBusy, attachmentProgress: eventAttachmentProgress, addAttachments: addEventAttachments, addSharedAttachment: addEventSharedAttachment, removeAttachment: removeEventAttachment, openDateTimePicker, applyPickerValue, chooseRecurrenceEndType, saveEvent, startEventSelection, toggleEventSelection, cancelEventSelection, confirmBulkDelete, deleteEvent, openEditor, openDraftEditor, applyDraftEditorRecognition } = useEventController(token, events, selected, load);
  const { tab, profileSubpage, organizationSubpage, calendarSubpage, chatSubpage, navigationDirection, title: routeHeading, showBack, navigateToRoute, navigateTab, openDeepLink, goBack, resetNavigation } = useAppNavigation(
    () => { setTodoComposerOpen(false); setTodoBulkSelecting(false); setSelectedTodoIds(new Set()); Keyboard.dismiss(); },
  );
  const [sharedRecognition, setSharedRecognition] = useState<{ kind: DraftKind; session: number } | null>(null);
  async function handleIncomingShare(kind: DraftKind, shared: SharedImage) {
    if (!token) return;
    navigateToRoute({ tab: kind === 'event' ? '日历' : '待办' });
    const session = kind === 'event' ? openDraftEditor() : openDraftTodo();
    setSharedRecognition({ kind, session });
    if (kind === 'event') void addEventSharedAttachment(shared);
    else void addTodoSharedAttachment(shared);
    try {
      const draft = pickRecognitionPrefill(await recognizeSharedImage(token, kind, shared));
      const stillOpen = kind === 'event'
        ? applyDraftEditorRecognition(session, draft)
        : applyDraftTodoRecognition(session, draft);
      if (stillOpen && !draft) {
        Alert.alert(
          kind === 'event' ? '未识别到日程信息' : '未识别到待办信息',
          '原图会作为附件保留，请手动补充内容后保存；也可以重新分享图片重试。',
        );
      }
    } catch (error) {
      const stillOpen = kind === 'event'
        ? applyDraftEditorRecognition(session, null)
        : applyDraftTodoRecognition(session, null);
      if (stillOpen) {
        const message = error instanceof Error && error.message ? error.message : '图片识别失败，请重试。';
        Alert.alert('自动识别未完成', `${message}\n可手动填写，或重新分享图片重试。`);
      }
    } finally {
      setSharedRecognition(current => current?.session === session ? null : current);
    }
  }
  useIncomingShare({
    token,
    onEvent: shared => { void handleIncomingShare('event', shared); },
    onTodo: shared => { void handleIncomingShare('todo', shared); },
  });
  useEffect(() => {
    setSharedRecognition(current => {
      if (!current) return current;
      if (current.kind === 'event' && !editor) return null;
      if (current.kind === 'todo' && !todoComposerOpen) return null;
      return current;
    });
  }, [editor, todoComposerOpen]);
  useEffect(() => {
    if (token && account?.id != null && (tab === '日历' || tab === '组织')) void organizationCalendar.refresh();
  }, [tab, token, account?.id, organizationCalendar.refresh]);

  // 任务条/通知通过 chronoflow:// 深链打开指定模块，不再沿用上一次停留的页面。
  const [pendingDeepLink, setPendingDeepLink] = useState<DeepLinkTarget | null>(null);
  const [focusedOrganizationTodoId, setFocusedOrganizationTodoId] = useState<number | null>(null);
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
    // 组织日程需要等组织分页数据回来后再按 id 定位，避免只跳到默认月份。
    if (focus?.source === 'organization' && focus.kind === 'event' && !organizationCalendar.ready && !organizationCalendar.error) return;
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
      } else {
        const content = organizationCalendar.items.find(item => item.id === focus.id && item.kind === 'event');
        if (content?.scheduledAt) {
          applyDate(new Date(content.scheduledAt));
          openDeepLink({ tab: '日历' });
          openOrganizationEvent({
            id: -content.id,
            user_id: 0,
            title: content.title,
            start_at: content.scheduledAt,
            notes: content.notes,
            recurrence: null,
            skipped_dates: [],
            organization_name: content.organizationName,
          });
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
      setFocusedOrganizationTodoId(focus.id);
      openDeepLink({ tab: '组织', organizationSubpage: 'todos' });
      return;
    }

    setFocusedOrganizationTodoId(null);
    openDeepLink(target.route);
  }, [pendingDeepLink, token, account?.id, events, todos, organizationCalendar.items, organizationCalendar.ready, organizationCalendar.error, openDeepLink, openEditor, openTodoEditor]);
  useEffect(() => {
    if (tab === '组织' && organizationSubpage === 'todos') return;
    const waitingOrganizationTodo = pendingDeepLink?.focus?.source === 'organization'
      && pendingDeepLink.focus.kind === 'todo';
    if (!waitingOrganizationTodo) setFocusedOrganizationTodoId(null);
  }, [tab, organizationSubpage, pendingDeepLink]);
  // 统一的页面身份：同一层级的所有页面共用同一套转场，不再各模块各写一份。
  const windowDimensions = useWindowDimensions();
  const screenWidth = windowDimensions.width;
  // 只有 5 个主页面（日历 / 待办 / 组织 / 纪灵 / 我的，且无任何子页面）显示底部 tab 栏。
  // 进入任一子页面（设置、个人资料、组织子页…）或日程编辑时都不显示。
  // 底部 tab 栏仅在这 5 个主页面显示；「统计」是从日历进入的独立页面，不算主页面。
  const PRIMARY_TABS: ReadonlyArray<string> = ['日历', '待办', '组织', '纪灵', '我的'];
  const isSubpageRoute = !PRIMARY_TABS.includes(tab)
    || Boolean(profileSubpage || organizationSubpage || calendarSubpage || chatSubpage)
    || editor;
  const routeKey = [
    tab,
    profileSubpage ?? '',
    organizationSubpage ?? '',
    calendarSubpage ?? '',
    chatSubpage ?? '',
    editor ? '日程编辑' : '',
  ].join('|');
  const profileController = useProfileController(token, account, setAccount, profileSubpage, handleCredentialChange);
  const profileScrollRef = useRef<React.ComponentRef<typeof KeyboardAwareScrollView>>(null);
  const lastProfileSubpage = useRef<string>('');
  useEffect(() => {
    const next = profileSubpage ?? '';
    if (next === lastProfileSubpage.current) return;
    lastProfileSubpage.current = next;
    if (next) {
      profileScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [profileSubpage]);
  const { emailDraft, setEmailDraft, emailCode, setEmailCode, emailHint, setEmailHint, emailBusy, emailCodeCooldown, emailEditing, setEmailEditing, emailStep, setEmailStep, setEmailCodeSent, avatarBusy, nicknameDraft, setNicknameDraft, nicknameHint, setNicknameHint, nicknameBusy, phoneStep, setPhoneStep, phoneDraft, setPhoneDraft, currentPhoneCode, setCurrentPhoneCode, newPhoneCode, setNewPhoneCode, phoneHint, setPhoneHint, phoneBusy, currentPhoneCooldown, newPhoneCooldown, realNameModal, setRealNameModal, setRealName, setIdNumber, setMetaInfo, realNameBusy, realNameWebVisible, requestEmailBindingCode, bindEmail, changeAvatar, requestRemoveAvatar, updateNickname, requestPhoneChangeCode, changePhone, refreshRealNameStatus } = profileController;
  function navigateProfileSubpage(nextPage: ProfileSubpage) {
    if (nextPage === '昵称修改') {
      setNicknameDraft(account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : ''));
      setNicknameHint('');
    }
    if (nextPage === '手机号修改') {
      setPhoneStep(1); setPhoneDraft(''); setCurrentPhoneCode(''); setNewPhoneCode(''); setPhoneHint('');
    }
    if (nextPage === '邮箱绑定') {
      setEmailStep(1); setEmailCodeSent(false);
      setEmailDraft(''); setEmailCode(''); setEmailHint(''); setEmailEditing(false);
    }
    navigateToRoute({ tab: '我的', profileSubpage: nextPage });
  }
  const [todoPickerStep, setTodoPickerStep] = useState<'date' | 'time'>('date');
  const [imageChoiceVisible, setImageChoiceVisible] = useState(false);
  const [imageDraftKind, setImageDraftKind] = useState<DraftKind>('event');
  const imageRecognition = useImageRecognition(token);
  const [searchQuery, setSearchQuery] = useState('');
  const { chatMessages, chatDraft, setChatDraft, chatSending, chatError, chatConversations,
    activeConversationId, chatHistoryVisible, chatHistoryLoading, chatHistoryDrawerWidth,
    chatHistoryTranslateX, contextUsagePercent, resetChatSession, stopTimeWrites, openChatHistory, closeChatHistory,
    selectChatConversation, startNewChat, deleteChatConversation, sendChat } = useChatController(token, tab, AI_CHAT_ENABLED);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (editor || realNameModal || realNameWebVisible || legalPage !== null || mapVisible || chatHistoryVisible || consentPrompt !== null || deletePromptVisible) return false;
      if (todoBulkSelecting) { if (!todoBulkDeleting) { setTodoBulkSelecting(false); setSelectedTodoIds(new Set()); } return true; }
      if (bulkSelecting) { if (!bulkDeleting) { setBulkSelecting(false); setSelectedEventIds(new Set()); } return true; }
      if (tab === '待办' && todoComposerOpen && !todoKeyboardVisible) { setTodoComposerOpen(false); return true; }
      // 页面层级逐级返回：子页面 / 流程页 → 标签主页 → 日历首页。
      if (showBack) { goBack(); return true; }
      return false;
    });
    return () => subscription.remove();
  }, [editor, realNameModal, realNameWebVisible, legalPage, mapVisible, chatHistoryVisible, consentPrompt, deletePromptVisible, showBack, bulkSelecting, bulkDeleting, todoComposerOpen, todoKeyboardVisible, todoBulkSelecting, todoBulkDeleting]);


  useEffect(() => {
    let active = true;
    const generation = sessionGeneration.current;
    const current = () => active && generation === sessionGeneration.current;
    Promise.all([
      skipSessionRestore ? Promise.resolve(null) : getSessionToken(),
      AsyncStorage.getItem(LEGAL_CONSENT_KEY),
      AsyncStorage.getItem(AGE_GROUP_KEY),
    ]).then(async ([savedToken, consentValue, ageValue]) => {
      if (!current()) return;
      let consent: { version?: string; ageGroup?: string } | null = null;
      try { consent = JSON.parse(consentValue || 'null'); } catch { consent = null; }
      const ageConfirmedBefore = ageValue === '12plus';
      const policyAcceptedBefore = consent?.version === LEGAL_POLICY_VERSION;
      setAgeConfirmed(ageConfirmedBefore);
      setPolicyAccepted(Boolean(policyAcceptedBefore));
      if (ageConfirmedBefore && policyAcceptedBefore && savedToken) {
        setToken(savedToken);
        // 上次同意若未同步到服务端（网络失败 / 端点暂未上线），启动时补一次。
        void flushPendingConsent(savedToken, LEGAL_POLICY_VERSION);
        try { await load(savedToken); }
        catch (error) {
          if (!current() || currentToken.current !== savedToken) return;
          if (error instanceof ApiError && error.isUnauthorized) {
            await removeSessionToken();
            if (current() && currentToken.current === savedToken) setToken(null);
          } else setLoadError(true);
        }
      } else if (!ageConfirmedBefore) {
        await removeSessionToken();
        if (current()) await AsyncStorage.multiRemove([CHILD_PRIVACY_CONSENT_KEY, AGE_GROUP_KEY]);
      }
    }).catch(() => {
      if (current()) Alert.alert('本地数据不可用', '无法读取本地登录或授权信息，请检查设备存储后重试。');
    }).finally(() => { if (current()) setBooting(false); });
    return () => { active = false; };
  }, [load, skipSessionRestore]);

  // 已有会话期间，重试未同步的隐私同意记录（网络恢复 / 多设备登录后）。
  useEffect(() => {
    if (!token) return;
    const flush = () => { void flushPendingConsent(token, LEGAL_POLICY_VERSION); };
    flush();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') flush(); });
    return () => subscription.remove();
  }, [token]);

  // 会话中途失效或账号停用时统一回到登录页，避免每屏各自报"请求失败"而无法恢复。
  useEffect(() => {
    setUnauthorizedHandler(rejectedToken => {
      if (currentToken.current !== rejectedToken) return;
      currentToken.current = null;
      // 清理全部会话数据，并重建界面状态，避免上一账号的表单草稿残留。
      void clearLocalSession().then(result => {
        Alert.alert('登录已失效', result.tokenCleared && result.preferencesCleared
          ? '为保护账号安全，请重新登录。'
          : '当前界面已退出，但本地存储清理未完成；请检查设备存储。');
      });
    });
    return () => setUnauthorizedHandler(null);
    // Alert 与 resetNavigation 均为稳定引用；只在挂载时注册一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function hasRequiredConsent() {
    return ageConfirmed && policyAccepted;
  }
  async function toggleAgeConfirmation() {
    const nextValue = !ageConfirmed;
    setAgeConfirmed(nextValue);
    if (nextValue) await AsyncStorage.setItem(AGE_GROUP_KEY, '12plus');
    else {
      try {
        await AsyncStorage.removeItem(AGE_GROUP_KEY);
      } catch {
        setAgeConfirmed(true);
        Alert.alert('无法更新年龄确认', '本地存储不可用，请检查设备后重试。');
        return;
      }
      const result = await clearLocalSession();
      if (!result.tokenCleared || !result.preferencesCleared)
        Alert.alert('本地清理未完成', '当前界面已退出，但部分本地数据未能清除，请检查设备存储。');
    }
  }
  async function clearLocalSession(clearConsent = false, deleteUserPreferences = false) {
    // 必须在 setToken(null) 之前启动：shutdown 需要旧 token 提交悬浮条上的离线勾选。
    const taskBarShutdown = taskBarShutdownRef.current().catch(() => undefined);
    sessionGeneration.current++;
    setBooting(true);
    const preferenceWrites = organizationCalendar.stopPreferenceWrites();
    const chatWrites = stopTimeWrites();
    resetChatSession();
    setToken(null);
    clear();
    resetNavigation();
    // 撤回 / 退出时同时收回地图同意，下次进入重新说明。
    void mapConsent.withdraw();
    const keysToRemove = ['chronoflow-chat-last-request-at', MAP_CONSENT_KEY];
    if (deleteUserPreferences && account?.id != null) keysToRemove.push(hiddenOrganizationsKey(account.id));
    if (clearConsent) keysToRemove.push(LEGAL_CONSENT_KEY, CHILD_PRIVACY_CONSENT_KEY, AGE_GROUP_KEY);
    const result = await clearPersistedSession(removeSessionToken, async () => {
      await Promise.all([preferenceWrites, chatWrites, taskBarShutdown]);
      await AsyncStorage.multiRemove(keysToRemove);
    });
    setPhone(''); setCode(''); setError(''); setCodeMessage(''); setCodeCooldown(0);
    if (clearConsent) { setPolicyAccepted(false); setAgeConfirmed(false); setConsentDeclined(false); }
    setLoadError(false);
    // If persistent token removal failed, never restore that token in this app process.
    onSessionCleared(!result.tokenCleared);
    return result;
  }
  /**
   * 凭证变更（更换手机号 / 设置或修改个人密码）成功后，服务端已撤销该用户全部令牌（含本机）。
   * 因此在成功回调内主动清理本地会话并回到登录页，而不是等后续请求 401 再兜底退出。
   */
  async function handleCredentialChange(event: CredentialChangeEvent) {
    if (!shouldEndSession({ event, succeeded: true })) return;
    const notice = credentialChangeNotice(event);
    try {
      const result = await clearLocalSession();
      Alert.alert(notice.title, [
        notice.message,
        !result.tokenCleared || !result.preferencesCleared ? '部分本地数据未能清除，请检查设备存储。' : '',
      ].filter(Boolean).join('\n'));
    } catch {
      // clearLocalSession 已经同步清空内存令牌与界面状态；本地存储清理异常时仍要明确退出。
      Alert.alert(notice.title, `${notice.message}\n本地数据清理未完成，请检查设备存储。`);
    }
  }
  // 退出登录必须本地优先：先清本地会话，再尽力撤销服务端会话。
  // 否则离线时用户无法退出（交出手机、公共设备等场景的隐私风险）。
  async function logout() {
    if (!token) return;
    const previousToken = token;
    const result = await clearLocalSession();
    const revoked = await revokeSession(previousToken);
    if (!result.tokenCleared || !result.preferencesCleared || !revoked) {
      Alert.alert('退出未完全完成', [
        !result.tokenCleared || !result.preferencesCleared ? '当前界面已退出，但部分本地数据未能清除，请检查设备存储。' : '',
        !revoked ? '服务端会话可能在令牌到期前仍有效。' : '',
      ].filter(Boolean).join('\n'));
    }
  }
  async function withdrawPrivacyConsent() {
    if (!token || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteAccount(token);
      const result = await clearLocalSession(true, true);
      Alert.alert('已撤回并注销', result.tokenCleared && result.preferencesCleared
        ? '账号已注销，关联账号数据已删除；依法需要保留的信息除外。'
        : '账号已注销，但部分本地数据未能清除，请检查设备存储。');
    } catch (err) {
      Alert.alert('撤回失败', err instanceof Error ? err.message : '请稍后重试');
    } finally {
      setDeleteBusy(false);
    }
  }
  function declinePrivacyConsent() {
    if (permissionsRequesting.current) return;
    setConsentDeclined(true);
  }
  async function acceptPrivacyConsent() {
    if (permissionsRequesting.current) return;
    permissionsRequesting.current = true;
    setPermissionsBusy(true);
    try {
      setConsentDeclined(false);
      await AsyncStorage.setItem(LEGAL_CONSENT_KEY, JSON.stringify({ version: LEGAL_POLICY_VERSION, ageGroup: '12plus', acceptedAt: new Date().toISOString() }));
      setPolicyAccepted(true);
      const savedToken = skipSessionRestore ? null : await getSessionToken();
      if (savedToken && ageConfirmed) {
        setToken(savedToken);
        // 已登录用户重新同意新政策：本地立即生效，同时把同意版本提交给服务端。
        // 失败只记录待重试（启动 / 回到前台时重试），不阻塞进入应用。
        void acceptPrivacyConsentOnServer(savedToken, LEGAL_POLICY_VERSION);
        try { await load(savedToken); } catch (error) { if (error instanceof ApiError && error.isUnauthorized) { await removeSessionToken(); setToken(null); } else setLoadError(true); }
      }
    } finally {
      permissionsRequesting.current = false;
      setPermissionsBusy(false);
    }
  }
  async function toggleOrganizationTodo(todo: OrganizationTodo, completed: boolean) {
    try { await organizationCalendar.completeTodo(todo, completed); }
    catch (error) { Alert.alert('组织待办更新失败', error instanceof Error ? error.message : '请稍后重试'); }
  }
  // 同时用于新建与编辑：editingTodo 为空时创建，否则更新该条待办。
  const calendarEvents = useMemo(() => [...events, ...organizationCalendar.events], [events, organizationCalendar.events]);
  const currentItems = useMemo(() => getOccurrences(calendarEvents, selected), [calendarEvents, selected]);
  // 搜索词防抖 200ms；小写化只做一次，避免每个字段每次按键都重复转换。
  const searchText = useDebouncedValue(searchQuery, 200).trim().toLocaleLowerCase();
  const startDate = new Date(startAt);
  const startDateLabel = formatChineseDate(startDate);
  const startTimeLabel = startDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const recurrenceEndDate = dateFromKey(endValue);
  const recurrenceEndDateLabel = recurrenceEndDate ? formatChineseDate(recurrenceEndDate) : '请选择日期';
  const recurrenceEndMinimum = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const nicknameAvailableAt = account?.nickname_change_available_at ? new Date(account.nickname_change_available_at) : null;
  const nicknameCoolingDown = Boolean(nicknameAvailableAt && nicknameAvailableAt.getTime() > Date.now());
  // 预建小写索引：数据变化时才重建，按键只做 includes()。
  const eventSearchIndex = useMemo(() => calendarEvents.map(event => ({
    event,
    haystack: [event.title, event.notes, event.place_name, event.address, event.organization_name]
      .filter((value): value is string => typeof value === 'string')
      .map(value => value.toLocaleLowerCase())
      .join('\u0000'),
  })), [calendarEvents]);
  const todoSearchIndex = useMemo(() => todos.map(todo => ({
    todo,
    haystack: todo.title.toLocaleLowerCase(),
  })), [todos]);
  const eventSearchResults = useMemo(
    () => (searchText
      ? eventSearchIndex.filter(entry => entry.haystack.includes(searchText)).map(entry => entry.event)
        .sort((a, b) => b.start_at.localeCompare(a.start_at))
      : []),
    [eventSearchIndex, searchText],
  );
  const todoSearchResults = useMemo(
    () => (searchText ? todoSearchIndex.filter(entry => entry.haystack.includes(searchText)).map(entry => entry.todo) : []),
    [todoSearchIndex, searchText],
  );
  const visibleEvents = (searchText ? eventSearchResults : currentItems).filter(event => event.organization_name == null);
  function openOrganizationEvent(event: EventItem) {
    Alert.alert(event.title, [event.organization_name ? `来自 ${event.organization_name}` : '', new Date(event.start_at).toLocaleString('zh-CN'), event.notes || '', '组织日程由管理员维护。'].filter(Boolean).join('\n'));
  }
  const allVisibleSelected = visibleEvents.length > 0 && visibleEvents.every(event => selectedEventIds.has(event.id));
  function toggleAllVisibleEvents() {
    if (bulkDeleting || !visibleEvents.length) return;
    setSelectedEventIds(current => { const next = new Set(current); visibleEvents.forEach(event => { if (allVisibleSelected) next.delete(event.id); else next.add(event.id); }); return next; });
  }



  /**
   * 所有地图 / 地点搜索入口的唯一入口。
   * 首次进入、拒绝后再次进入、撤回同意后再次进入都先展示同一份说明。
   */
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

  function requestAccountDeletion() {
    setDeletePromptVisible(true);
  }

  function openPrivacyFromPrompt() {
    if (consentPrompt) setResumeConsentPrompt(consentPrompt);
    setConsentPrompt(null);
    setLegalPage('privacy');
  }

  // 法律文本页是覆盖层：从任意页面进入，关闭后都回到进入它的页面（不会跳回首页或标签主页）。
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

  async function confirmAccountDeletion() {
    if (!token || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteAccount(token);
      const result = await clearLocalSession(false, true);
      let ageCleared = true;
      try { await AsyncStorage.removeItem(AGE_GROUP_KEY); } catch { ageCleared = false; }
      setAgeConfirmed(false);
      setDeletePromptVisible(false);
      Alert.alert('账号已注销', result.tokenCleared && result.preferencesCleared && ageCleared
        ? '账号已注销；依法需要保留的信息除外。'
        : '账号已注销，但部分本地数据未能清除，请检查设备存储。');
    } catch (err) { Alert.alert('注销失败', err instanceof Error ? err.message : '请稍后重试'); }
    finally { setDeleteBusy(false); }
  }

  if (booting) return <SafeAreaView style={styles.center}><ActivityIndicator color={accent} /></SafeAreaView>;
  if (token && loadError && !account) return <SafeAreaView style={styles.center}>
    <Text>暂时无法加载账号数据，请检查网络后重试。</Text>
    <Pressable style={[styles.primary, { marginTop: 16 }]} onPress={() => { setBooting(true); void load(token).then(() => setLoadError(false)).catch(async error => { if (error instanceof ApiError && error.isUnauthorized) { await removeSessionToken(); setToken(null); setLoadError(false); } }).finally(() => setBooting(false)); }}><Text style={styles.primaryText}>重试</Text></Pressable>
  </SafeAreaView>;
  if (!token) return <LoginScreen policyAccepted={policyAccepted} consentDeclined={consentDeclined}
    phone={phone} code={code} codeSending={codeSending} codeCooldown={codeCooldown} codeMessage={codeMessage}
    error={error} ageConfirmed={ageConfirmed} busy={busy} permissionsBusy={permissionsBusy}
    legalPage={legalPage} legalPageTitles={LEGAL_PAGE_TITLES} legalPageUrls={LEGAL_PAGE_URLS}
    setPhone={setPhone} setCode={setCode} setError={setError} setCodeMessage={setCodeMessage} setLegalPage={setLegalPage}
    requestCode={requestCode} signIn={signIn} toggleAgeConfirmation={toggleAgeConfirmation}
    declinePrivacyConsent={declinePrivacyConsent} acceptPrivacyConsent={acceptPrivacyConsent} closeLegalPage={closeLegalPage} />;

  // 待办输入框聚焦时显式启用键盘避让：
  // iOS 一直用 'padding'；Android 在输入框打开时才用 'padding'，
  // 中间部分依赖系统 adjustResize（app.json 未设置 softwareKeyboardLayoutMode，默认 resize）。
  // KeyboardAvoidingView 弹起量按自身布局计算，窗口已被压缩时弹起量自然为 0，不会重复顶起。
  const todoAvoidKeyboard = Platform.OS === 'ios' || (tab === '待办' && todoComposerOpen && todoComposerFocused);
  const todoAttachmentDisabled = todoAttachmentBusy || todoAttachments.length >= ATTACHMENT_MAX_COUNT;
  // Android 状态栏高度：SafeAreaView 用 paddingTop 预留后，KAV 的 frame.y 会包含这段。
  const statusBarOffset = Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) : 0;
  return <SafeAreaView style={[styles.safe, Platform.OS === 'android' && { paddingBottom: tab === '待办' && todoComposerOpen && todoKeyboardVisible ? 0 : insets.bottom }]}><StatusBar style="dark" /><KeyboardAvoidingView style={{ flex: 1 }} behavior={todoAvoidKeyboard ? 'padding' : undefined} keyboardVerticalOffset={statusBarOffset}>{tab !== '我的' && !(tab === '组织' && organizationSubpage) && !chatSubpage && calendarSubpage !== '图片草稿' && !editor && <View style={styles.appHeader}>
    {tab === '日历' && <View style={styles.topbarSearchRow}><View style={[styles.searchBox, styles.topbarSearchBox]}><MaterialDesignIcons name="magnify" size={20} color="#6b6b6b" /><TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="搜索日程和待办" returnKeyType="search" style={styles.searchInput}/>{!!searchQuery && <Pressable onPress={() => setSearchQuery('')} hitSlop={8}><MaterialDesignIcons name="close" size={20} color="#6b6b6b" /></Pressable>}</View><Pressable disabled={bulkSelecting} onPress={() => navigateToRoute({ tab: '统计' })} style={styles.topbarIconButton} accessibilityLabel="数据统计"><ToolbarGlyph name="stats" color="#666666" /></Pressable></View>}
    {tab === '待办' && <View style={styles.todoHeader}><Text style={styles.todoHeaderTitle}>待办</Text></View>}
    {tab === '组织' && <View style={styles.todoHeader}><Text style={styles.todoHeaderTitle}>组织</Text></View>}
    {tab === '纪灵' && !AI_CHAT_ENABLED && <View style={styles.todoHeader}><Text style={styles.todoHeaderTitle}>纪灵</Text></View>}
    {tab === '纪灵' && AI_CHAT_ENABLED && <View style={styles.chatTop}><Pressable onPress={openChatHistory} disabled={chatSending} style={styles.topbarIconButton} accessibilityLabel="历史会话"><ToolbarGlyph name="history" /></Pressable><View style={styles.chatHeaderTitle}><Text style={styles.chatHeaderName}>纪灵</Text></View><Pressable onPress={startNewChat} disabled={chatSending} style={styles.topbarIconButton} accessibilityLabel="新建会话"><ToolbarGlyph name="new" /></Pressable></View>}
    {tab === '统计' && <Pressable onPress={goBack} style={styles.statsBackButton}><MaterialDesignIcons name="chevron-left" size={26} color="#242424" /></Pressable>}
  </View>}
    <View style={{ flex: 1 }}>
    {tab === '日历' ? (calendarSubpage === '图片草稿' ? <ImageDraftScreen token={sessionToken} kind={imageDraftKind} initialItems={imageRecognition.result?.items} onChooseAnother={() => { goBack(); imageRecognition.reset(); setImageChoiceVisible(true); }} onBack={goBack} onSaved={() => { imageRecognition.reset(); goBack(); Alert.alert('添加成功', imageDraftKind === 'event' ? '日程已添加。' : '待办已添加。'); }} reload={load} /> : editor ? <View style={{ flex: 1 }}><KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={statusBarOffset}><View style={styles.formHeader}><Pressable disabled={eventSaving} onPress={() => setEditor(false)}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>{editing ? '编辑日程' : '新建日程'}{TEST_BUILD_TAG ? ` · ${TEST_BUILD_TAG}` : ''}</Text><Pressable disabled={eventSaving} onPress={saveEvent}><Text style={styles.saveText}>{eventSaving ? '保存中…' : '保存'}</Text></Pressable></View><KeyboardAwareScrollView contentContainerStyle={styles.formContent}><Text style={styles.formLabel}>日程名称 <Text style={{ color: '#d43838' }}>*</Text></Text><TextInput value={title} onChangeText={setTitle} placeholder="日程名称" style={styles.formInput} autoFocus />
      {sharedRecognition?.kind === 'event' && <RecognitionBanner />}
      <Text style={styles.formLabel}>日期和时间 <Text style={{ color: '#d43838' }}>*</Text></Text><View style={styles.dateTimeRow}><Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('startDate')}><Text style={styles.dateTimeCaption}>日期</Text><Text style={styles.dateTimeValue}>{startDateLabel}</Text></Pressable><Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('startTime')}><Text style={styles.dateTimeCaption}>时间</Text><Text style={styles.dateTimeValue}>{startTimeLabel}</Text></Pressable></View>
      <Text style={styles.formLabel}>备注</Text><TextInput value={notes} onChangeText={setNotes} placeholder="添加一点说明" multiline maxLength={EVENT_NOTES_MAX_LENGTH} style={[styles.formInput, styles.multiline]} />
      {notes.length >= EVENT_NOTES_MAX_LENGTH - 200 && <Text style={styles.formHint}>备注最多 {EVENT_NOTES_MAX_LENGTH} 字，还可输入 {Math.max(0, EVENT_NOTES_MAX_LENGTH - notes.length)} 字</Text>}
      <Text style={styles.formLabel}>地点</Text><View style={{ flexDirection: 'row', alignItems: 'center' }}><TextInput value={placeText} onChangeText={value => { setPlaceText(value); setPlace(null); setPlaceResults([]); setPlaceSearchError(false); setPlaceSearching(Boolean(value.trim())); setPlaceSearchComplete(false); setPlaceSearchOpen(true); }} onFocus={() => void requestMap('calendar-search')} placeholder="输入地点搜索" style={[styles.formInput, { flex: 1 }]} /><Pressable onPress={() => void requestMap('calendar-picker')} accessibilityRole="button" accessibilityLabel="打开地图选点" style={{ paddingHorizontal: 15, paddingVertical: 10 }}><MapGlyph /></Pressable></View>
      {editor && mapConsent.accepted && placeSearchOpen && !!placeText.trim() && <PlaceSearch keyword={placeText} onSearching={keyword => { if (keyword === placeText.trim()) { setPlaceResults([]); setPlaceSearchError(false); setPlaceSearching(true); setPlaceSearchComplete(false); } }} onResults={(keyword, results, error) => { if (keyword === placeText.trim()) { setPlaceResults(results); setPlaceSearchError(error); setPlaceSearching(false); setPlaceSearchComplete(true); } }} />}
      {placeSearchOpen && !!placeText.trim() && mapConsent.accepted && (placeResults.length > 0 || placeSearchError || placeSearching || placeSearchComplete) && <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator style={{ maxHeight: 220, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e6e6e6', borderRadius: 10, marginTop: 4 }}>{placeResults.map((result, index) => <Pressable key={`${result.latitude}-${result.longitude}-${index}`} onPress={() => { setPlace(result); setPlaceText(result.name); setPlaceSearchOpen(false); setPlaceResults([]); setPlaceSearching(false); setPlaceSearchComplete(false); }} style={{ padding: 12, borderBottomWidth: index === placeResults.length - 1 ? 0 : 1, borderColor: '#eee' }}><Text>{result.name}</Text>{!!result.address && <Text style={{ color: '#888', marginTop: 3 }} numberOfLines={1}>{result.address}</Text>}</Pressable>)}{placeSearching && <Text style={{ padding: 12, color: '#888' }}>搜索中…</Text>}{placeSearchError && <Text style={{ padding: 12, color: '#888' }}>搜索暂不可用，请尝试使用地图选点</Text>}{placeSearchComplete && !placeSearching && !placeSearchError && placeResults.length === 0 && <Text style={{ padding: 12, color: '#888' }}>没有找到地点，请换个关键词</Text>}</ScrollView>}
      <Text style={styles.formLabel}>详细地址</Text><TextInput value={manualAddress} onChangeText={setManualAddress} placeholder="门牌号、楼栋等" style={styles.formInput} />
      <View style={styles.formToggleRow}><View><Text style={styles.formLabelNoMargin}>重复</Text><Text style={styles.helper}>{repeat ? `每 ${repeatEvery || '1'} ${({ day: '天', week: '周', month: '月', year: '年' } as const)[repeatUnit]}重复` : '不重复'}</Text></View><Pressable onPress={() => setRepeat(!repeat)} style={[styles.switch, repeat && styles.switchOn]}><View style={[styles.switchKnob, repeat && styles.switchKnobOn]} /></Pressable></View>
      {repeat && <View style={styles.recurBox}><Text style={styles.helper}>每隔 <Text style={{ color: '#d43838' }}>*</Text></Text><View style={styles.recurRow}><TextInput value={repeatEvery} onChangeText={setRepeatEvery} keyboardType="number-pad" style={[styles.formInput, { width: 70, textAlign: 'center' }]} />{(['day', 'week', 'month', 'year'] as const).map((unit, i) => <Pressable key={unit} onPress={() => setRepeatUnit(unit)} style={[styles.unitChip, repeatUnit === unit && styles.unitChipActive]}><Text style={[styles.unitText, repeatUnit === unit && styles.unitTextActive]}>{['天', '周', '月', '年'][i]}</Text></Pressable>)}</View>
        <Text style={styles.formLabel}>结束条件 <Text style={{ color: '#d43838' }}>*</Text></Text><View style={styles.recurRow}>{(['date', 'count'] as const).map((t, i) => <Pressable key={t} onPress={() => chooseRecurrenceEndType(t)} style={[styles.unitChip, endType === t && styles.unitChipActive]}><Text style={[styles.unitText, endType === t && styles.unitTextActive]}>{['指定日期', '指定次数'][i]}</Text></Pressable>)}</View>{endType === 'date' ? <Pressable style={styles.dateTimeButton} onPress={() => openDateTimePicker('recurrenceEnd')}><Text style={styles.dateTimeCaption}>结束日期</Text><Text style={styles.dateTimeValue}>{recurrenceEndDateLabel}</Text></Pressable> : <><View style={styles.reminderInputRow}>
          <TextInput value={endValue} onChangeText={setEndValue} placeholder="重复次数" keyboardType="number-pad" style={[styles.formInput, styles.reminderInput]} />
          <Text style={styles.reminderUnit}>次</Text>
        </View>
        </>}</View>}
      <View style={styles.formToggleRow}>
        <View><Text style={styles.formLabelNoMargin}>提醒</Text><Text style={styles.helper}>{reminderOn ? (reminderAhead ? `提前 ${reminderMinutes || '0'} 分钟提醒` : '准时提醒') : '不提醒'}</Text></View>
        <Pressable onPress={() => setReminderOn(!reminderOn)} style={[styles.switch, reminderOn && styles.switchOn]} accessibilityRole="switch" accessibilityState={{ checked: reminderOn }}>
          <View style={[styles.switchKnob, reminderOn && styles.switchKnobOn]} />
        </Pressable>
      </View>
      {reminderOn && <View style={styles.recurBox}>
        <Text style={styles.formLabel}>提醒方式</Text>
        <View style={styles.recurRow}>
          <Pressable onPress={() => setReminderAhead(false)} style={[styles.unitChip, !reminderAhead && styles.unitChipActive]}>
            <Text style={[styles.unitText, !reminderAhead && styles.unitTextActive]}>准时</Text>
          </Pressable>
          <Pressable onPress={() => setReminderAhead(true)} style={[styles.unitChip, reminderAhead && styles.unitChipActive]}>
            <Text style={[styles.unitText, reminderAhead && styles.unitTextActive]}>提前</Text>
          </Pressable>
        </View>
        {reminderAhead && <>
          <Text style={styles.helper}>提醒分钟数 <Text style={{ color: '#d43838' }}>*</Text></Text><View style={styles.reminderInputRow}>
            <TextInput value={reminderMinutes} onChangeText={setReminderMinutes} keyboardType="number-pad" placeholder="提醒分钟数" style={[styles.formInput, styles.reminderInput]} />
            <Text style={styles.reminderUnit}>分钟前</Text>
          </View>
        </>}
      </View>}
      <View style={styles.attachmentSection}>
      <View style={styles.attachmentSectionHeader}><View><Text style={styles.attachmentSectionTitle}>附件</Text></View><Text style={styles.attachmentSectionCount}>{eventAttachments.length} / {ATTACHMENT_MAX_COUNT}</Text></View>
      <AttachmentField token={token} attachments={eventAttachments} busy={eventAttachmentBusy}
        progress={eventAttachmentProgress}
        onAddImages={() => void addEventAttachments('images')}
        onTakePhoto={() => void addEventAttachments('camera')}
        onAddFiles={() => void addEventAttachments('documents')}
        onRemove={removeEventAttachment} />
      <Text style={styles.attachmentSectionHint}>单个不超过 15MB · 支持图片、PDF、Office 和文本</Text>
      </View>
      </KeyboardAwareScrollView>{editing && <View style={styles.bottomNav}><Pressable disabled={eventSaving} onPress={deleteEvent} accessibilityRole="button" accessibilityLabel="删除日程" style={styles.navItem}><DeleteGlyph /><Text style={[styles.navText, { color: '#c93b32' }]}>删除</Text></Pressable></View>}</KeyboardAvoidingView></View> : <CalendarScreen events={calendarEvents} currentItems={currentItems} eventSearchResults={eventSearchResults}
      todoSearchResults={todoSearchResults} searchText={searchText} month={month} selected={selected}
      selectedEventIds={selectedEventIds} bulkSelecting={bulkSelecting} bulkDeleting={bulkDeleting}
      setSelected={setSelected} setMonth={setMonth} startEventSelection={startEventSelection}
      toggleEventSelection={toggleEventSelection} openEditor={openEditor} openOrganizationEvent={openOrganizationEvent} organizationLoadError={organizationCalendar.error} retryOrganizations={() => void organizationCalendar.refresh()} onImageDraft={AI_CHAT_ENABLED ? () => { if (imageRecognition.status === 'complete' && imageRecognition.result) { setImageDraftKind(imageRecognition.result.kind); navigateToRoute({ tab: '日历', calendarSubpage: '图片草稿' }); } else setImageChoiceVisible(true); } : undefined} recognition={{ status: imageRecognition.status, elapsed: imageRecognition.elapsed, error: imageRecognition.error, cancel: imageRecognition.reset }} />) : tab === '统计' ? <StatisticsScreen events={events} todos={todos} /> : tab === '待办' ? <TodoScreen todos={todos} todoBulkSelecting={todoBulkSelecting} todoBulkDeleting={todoBulkDeleting}
      selectedTodoIds={selectedTodoIds} startTodoSelection={startTodoSelection} toggleTodoSelection={toggleTodoSelection}
      openTodoEditor={openTodoEditor} toggleTodo={toggleTodo} deleteTodo={deleteTodo} /> : tab === '组织' ? <>{organizationSubpage && <View style={styles.profileSubpageHeader}><Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color="#242424" /></Pressable><Text style={styles.profileSubpageTitle}>{routeHeading}</Text><View style={{ width: 22 }} /></View>}<KeyboardAwareScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"><OrganizationPage token={sessionToken} page={organizationSubpage} focusedTodoId={focusedOrganizationTodoId} onOpenPage={page => navigateToRoute({ tab: '组织', organizationSubpage: page })} onBack={goBack} organizations={organizationCalendar.organizations} hiddenOrganizations={organizationCalendar.hidden} onToggleOrganization={organizationCalendar.toggle} refreshCalendar={organizationCalendar.refresh} calendarError={organizationCalendar.error} calendarReady={organizationCalendar.ready} calendarTruncated={organizationCalendar.truncated} organizationTodos={{ todos: organizationCalendar.todos, ready: organizationCalendar.ready, error: organizationCalendar.error, truncated: organizationCalendar.truncated, busy: organizationCalendar.todoBusy }} onToggleOrganizationTodo={toggleOrganizationTodo} /></KeyboardAwareScrollView></> : tab === '纪灵' ? chatSubpage ? <ImageDraftScreen token={sessionToken} kind={imageDraftKind} onBack={goBack} onSaved={() => { goBack(); Alert.alert('添加成功', imageDraftKind === 'event' ? '日程已添加。' : '待办已添加。'); }} reload={load} /> : <ChatScreen enabled={AI_CHAT_ENABLED} messages={chatMessages} draft={chatDraft}
      sending={chatSending} error={chatError} contextUsagePercent={contextUsagePercent}
      onDraftChange={setChatDraft} onSend={sendChat} /> : <>
      {profileSubpage && <View style={styles.profileSubpageHeader}><Pressable onPress={goBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="返回"><MaterialDesignIcons name="chevron-left" size={27} color="#242424" /></Pressable><Text style={styles.profileSubpageTitle}>{routeHeading}</Text><View style={{ width: 22 }} /></View>}
      <KeyboardAwareScrollView ref={profileScrollRef} contentContainerStyle={styles.content}>
      {!profileSubpage && <>
      <Pressable onPress={() => navigateProfileSubpage('个人资料')} style={styles.profileHero} accessibilityRole="button" accessibilityLabel="个人资料">
        <UserAvatar url={account?.avatar_url} size={48} boxSize={70} />
        <View style={styles.profileHeroDetails}>
          <Text style={styles.profileName}>{account?.nickname || (account?.phone ? `${account.phone.slice(-4)}用户` : '时纪流用户')}</Text>
          <Text style={styles.profilePhone}>{account?.phone || '账号信息加载中'}</Text>
          <Text style={styles.profileId}>账号 ID：{account?.id ?? '—'}</Text>
        </View>
        <MaterialDesignIcons name="chevron-right" size={22} color="#b0b0b0" />
      </Pressable>
      <View style={styles.settingsActionGroupSingle}>
        <NavRow icon="crown-outline" label="会员" onPress={() => navigateProfileSubpage('会员')} />
        <NavRow icon="cog-outline" label="设置" onPress={() => navigateProfileSubpage('设置')} last />
      </View>
      </>}
      {profileSubpage === '会员' && <>
        <View style={styles.memberHero}>
          <Text style={styles.comingSoonTitle}>目前所有功能均免费</Text>
        </View>

        <View style={styles.profileCard}>
          <InfoRow label="日程与待办" value="免费" />
          <InfoRow label="提醒通知" value="免费" />
          <InfoRow label="地图选点" value="免费" />
          <InfoRow label="跨设备同步" value="免费" last />
        </View>

      </>}
      {profileSubpage === '设置' && <>
        <Text style={styles.profileSectionTitle}>日历</Text>
        <View style={styles.profileCard}>
          <NavRow
            icon="calendar-sync-outline"
            label="同步到系统日历"
            value={systemCalendar.busy ? '同步中…' : systemCalendar.enabled ? '已开启' : '未开启'}
            onPress={() => { void systemCalendar.toggle(); }}
            last
          />
        </View>
        <Text style={styles.profileHint}>开启后，个人日程会写入系统「时纪流」日历，范围为最近 30 天至未来 180 天；关闭或退出登录会删除已同步日程。</Text>

        {Platform.OS === 'android' && <>
          <Text style={styles.profileSectionTitle}>桌面</Text>
          <View style={styles.profileCard}>
            <NavRow icon="widgets-outline" label="添加桌面组件" value="今日日程与待办"
              onPress={() => Alert.alert('添加桌面组件',
                '若桌面没有弹出添加提示，请长按桌面空白处 → 小组件 → 时纪流，把 4×2 组件拖到桌面。',
                [
                  { text: '取消', style: 'cancel' },
                  { text: '尝试一键添加', onPress: () => { void pinWidget(); } },
                ])} last />
          </View>
        </>}

        <Text style={styles.profileSectionTitle}>账号</Text>
        <View style={styles.profileCard}>
          <NavRow icon="account-box-outline" label="个人资料" value={account?.phone || ''} onPress={() => navigateProfileSubpage('个人资料')} />
          <NavRow icon="shield-check-outline" label="实名认证" value={account?.real_name_verified ? account.real_name || '已认证' : '未认证'} onPress={() => navigateProfileSubpage('实名认证')} />
          <NavRow icon="lock-outline" label="账号密码" onPress={() => navigateProfileSubpage('账号密码')} />
          <NavRow icon="school-outline" label="加入租户" value={account?.tenant ? account.tenant.tenant_name : '未加入'} onPress={() => navigateProfileSubpage('加入租户')} last />
        </View>

        <Text style={styles.profileSectionTitle}>任务栏</Text>
        <View style={styles.profileCard}>
          <NavRow
            icon="view-dashboard-outline"
            label="顶部任务条"
            onPress={() => navigateProfileSubpage('任务条')}
          />
          <NavRow
            icon="help-circle-outline"
            label="任务条困惑"
            onPress={() => navigateProfileSubpage('任务条困惑')}
            last
          />
        </View>

        <Text style={styles.profileSectionTitle}>隐私与关于</Text>
        <View style={styles.profileCard}>
          <NavRow icon="clipboard-text-outline" label="个人信息清单" onPress={() => navigateProfileSubpage('个人信息清单')} />
          <NavRow icon="share-variant-outline" label="第三方共享清单" onPress={() => navigateProfileSubpage('第三方共享清单')} />
          <NavRow icon="information-outline" label="关于" value={`版本 ${APP_VERSION}`} onPress={() => navigateProfileSubpage('关于')} last />
        </View>

        <View style={styles.settingsActionGroup}>
          <Pressable onPress={() => Alert.alert('注销账号', '账号及关联的日程、待办、邮箱绑定和实名资料将被永久删除，无法恢复。', [{ text: '取消', style: 'cancel' }, { text: '确认注销', style: 'destructive', onPress: requestAccountDeletion }])} style={styles.settingsAction}>
            <Text style={styles.settingsActionText}>注销账号</Text>
          </Pressable>
          <Pressable onPress={() => void logout()} style={styles.settingsAction}>
            <Text style={styles.settingsActionText}>退出登录</Text>
          </Pressable>
        </View>
      </>}
      {profileSubpage === '账号密码' && !!sessionToken && <PersonalPasswordPage token={sessionToken} onChanged={() => void handleCredentialChange('password-change')} />}
      {profileSubpage === '任务条' && <TaskBarSettingsScreen
        available={taskBar.available}
        desktopEnabled={taskBar.desktopEnabled}
        statusEnabled={taskBar.statusEnabled}
        busy={taskBar.busy}
        running={taskBar.running}
        overlayPermission={taskBar.overlayPermission}
        usageAccess={taskBar.usageAccess}
        notificationsAllowed={taskBar.notificationsAllowed}
        batteryOptimizationIgnored={taskBar.batteryOptimizationIgnored}
        lockScreenHideTitles={taskBar.lockScreenHideTitles}
        pendingCount={taskBar.pendingCount}
        onToggleDesktop={taskBar.setDesktopEnabled}
        onToggleStatus={taskBar.setStatusEnabled}
        onRequestOverlay={taskBar.requestOverlayPermission}
        onRequestUsage={taskBar.requestUsagePermission}
        onRequestNotification={taskBar.requestNotificationPermission}
        onRequestBatteryOptimization={taskBar.requestBatteryOptimizationSetting}
        onOpenBackgroundSettings={taskBar.requestBackgroundSettings}
        onRestart={taskBar.restart}
        onToggleLockScreenPrivacy={taskBar.setLockScreenPrivacy}
        onRetryPending={taskBar.retryPendingCompletions}
        onOpenHelp={() => navigateProfileSubpage('任务条困惑')}
      />}
      {profileSubpage === '任务条困惑' && <TaskBarHelpScreen
        enabled={taskBar.enabled}
        desktopEnabled={taskBar.desktopEnabled}
        statusEnabled={taskBar.statusEnabled}
        running={taskBar.running}
        overlayPermission={taskBar.overlayPermission}
        usageAccess={taskBar.usageAccess}
        notificationsAllowed={taskBar.notificationsAllowed}
        itemCount={taskBar.itemCount}
      />}
      {profileSubpage === '加入租户' && !!sessionToken && <JoinTenantPage
        token={sessionToken}
        account={account}
        onChanged={() => { if (token) void load(token).catch(() => {}); }}
      />}
      {profileSubpage === '个人资料' && <PersonalProfilePage
        account={account}
        onEditAvatar={() => navigateProfileSubpage('更换头像')}
        onEditNickname={() => navigateProfileSubpage('昵称修改')}
        onEditPhone={() => navigateProfileSubpage('手机号修改')}
        onEditEmail={() => navigateProfileSubpage('邮箱绑定')}
        onRealName={() => navigateProfileSubpage('实名认证')}
      />}
      {profileSubpage === '更换头像' && <AvatarPage
        avatarUrl={account?.avatar_url}
        busy={avatarBusy}
        onPickFromLibrary={() => void changeAvatar('library')}
        onTakePhoto={() => void changeAvatar('camera')}
        onRemove={requestRemoveAvatar}
      />}
      {profileSubpage === '昵称修改' && <NicknamePage
        draft={nicknameDraft} setDraft={setNicknameDraft}
        hint={nicknameHint} busy={nicknameBusy} coolingDown={nicknameCoolingDown}
        availableAt={nicknameAvailableAt}
        onSave={updateNickname}
      />}
      {profileSubpage === '手机号修改' && <>
        {phoneStep === 1 ? <>
          <Text style={styles.profileSectionTitle}>第一步 · 验证当前手机号</Text>
          <View style={styles.profileCard}>
            <View style={styles.profileRow}><Text style={styles.profileLabel}>当前手机号</Text><Text style={styles.profileValue}>{account?.phone || '—'}</Text></View>
            <View style={styles.emailBindRow}>
              <TextInput value={currentPhoneCode} onChangeText={setCurrentPhoneCode} keyboardType="number-pad" placeholder="请输入验证码" style={[styles.profileInput, styles.emailCodeInput]} />
              <Pressable disabled={phoneBusy || currentPhoneCooldown > 0} onPress={() => void requestPhoneChangeCode('current')} style={[styles.profileAction, (phoneBusy || currentPhoneCooldown > 0) && styles.profileActionDisabled]}>
                <Text style={styles.profileActionText}>{currentPhoneCooldown ? `${currentPhoneCooldown} 秒` : '获取验证码'}</Text>
              </Pressable>
            </View>
            {!!phoneHint && <Text style={styles.profileHint}>{phoneHint}</Text>}
            <Pressable
              disabled={currentPhoneCode.trim().length < 4 || phoneBusy}
              onPress={() => { setPhoneHint(''); setPhoneStep(2); }}
              style={[styles.profileAction, currentPhoneCode.trim().length < 4 && styles.profileActionDisabled]}
            >
              <Text style={styles.profileActionText}>下一步</Text>
            </Pressable>
          </View>
        </> : <>
          <Text style={styles.profileSectionTitle}>第二步 · 绑定新手机号</Text>
          <View style={styles.profileCard}>
            <TextInput value={phoneDraft} onChangeText={setPhoneDraft} keyboardType="phone-pad" placeholder="请输入新手机号" style={styles.profileInput} />
            <View style={styles.emailBindRow}>
              <TextInput value={newPhoneCode} onChangeText={setNewPhoneCode} keyboardType="number-pad" placeholder="新手机号验证码" style={[styles.profileInput, styles.emailCodeInput]} />
              <Pressable disabled={!phoneDraft.trim() || phoneBusy || newPhoneCooldown > 0} onPress={() => void requestPhoneChangeCode('new')} style={[styles.profileAction, (!phoneDraft.trim() || phoneBusy || newPhoneCooldown > 0) && styles.profileActionDisabled]}>
                <Text style={styles.profileActionText}>{newPhoneCooldown ? `${newPhoneCooldown} 秒` : '获取验证码'}</Text>
              </Pressable>
            </View>
            {!!phoneHint && <Text style={[styles.profileHint, phoneHint.includes('已更新') && { color: success }]}>{phoneHint}</Text>}
            <View style={styles.realNameActions}>
              <Pressable onPress={() => { setPhoneHint(''); setPhoneStep(1); }} style={[styles.profileAction, styles.realNameRefresh, { flex: 1 }]}>
                <Text style={styles.profileActionText}>上一步</Text>
              </Pressable>
              <Pressable
                disabled={!phoneDraft.trim() || !currentPhoneCode.trim() || !newPhoneCode.trim() || phoneBusy}
                onPress={changePhone}
                style={[styles.profileAction, { flex: 1 }, (!phoneDraft.trim() || !currentPhoneCode.trim() || !newPhoneCode.trim() || phoneBusy) && styles.profileActionDisabled]}
              >
                <Text style={styles.profileActionText}>{phoneBusy ? '提交中…' : '确认更换'}</Text>
              </Pressable>
            </View>
          </View>
        </>}
      </>
      }
      {profileSubpage === '邮箱绑定' && <>
        {account?.email && !emailEditing ? (
          <>
            <Text style={styles.profileSectionTitle}>已绑定邮箱</Text>
            <View style={styles.profileCard}>
              <View style={[styles.profileRow, { borderBottomWidth: 0 }]}><Text style={styles.profileLabel}>邮箱</Text><Text style={styles.profileValue}>{account.email}</Text></View>
              <Pressable onPress={() => { setEmailStep(1); setEmailDraft(''); setEmailCode(''); setEmailHint(''); setEmailEditing(true); }} style={styles.profileAction}>
                <Text style={styles.profileActionText}>更换邮箱</Text>
              </Pressable>
            </View>
          </>
        ) : emailStep === 1 ? (
          <>
            <Text style={styles.profileSectionTitle}>第一步 · 填写邮箱</Text>
            <View style={styles.profileCard}>
              <TextInput value={emailDraft} onChangeText={setEmailDraft} autoCapitalize="none" keyboardType="email-address" placeholder="请输入邮箱地址" style={styles.profileInput} />
              {!!emailHint && <Text style={styles.profileHint}>{emailHint}</Text>}
              <Pressable
                disabled={!emailDraft.trim() || emailBusy}
                onPress={async () => {
                  const ok = await requestEmailBindingCode();
                  if (ok) { setEmailStep(2); setEmailCode(''); setEmailHint(''); }
                }}
                style={[styles.profileAction, (!emailDraft.trim() || emailBusy) && styles.profileActionDisabled]}
              >
                <Text style={styles.profileActionText}>{emailBusy ? '发送中…' : '发送验证码'}</Text>
              </Pressable>
              {!!account?.email && <Pressable onPress={() => { setEmailEditing(false); setEmailDraft(''); setEmailCode(''); setEmailHint(''); }} style={styles.profileAction}><Text style={styles.profileActionText}>取消</Text></Pressable>}
            </View>
          </>
        ) : (
          <>
            <Text style={styles.profileSectionTitle}>第二步 · 验证邮箱</Text>
            <View style={styles.profileCard}>
              <View style={styles.profileRow}><Text style={styles.profileLabel}>邮箱</Text><Text style={styles.profileValue}>{emailDraft.trim()}</Text></View>
              <View style={styles.emailBindRow}>
                <TextInput value={emailCode} onChangeText={setEmailCode} keyboardType="number-pad" placeholder="邮箱验证码" style={[styles.profileInput, styles.emailCodeInput]} />
                <Pressable disabled={emailBusy || emailCodeCooldown > 0} onPress={requestEmailBindingCode} style={[styles.profileAction, (emailBusy || emailCodeCooldown > 0) && styles.profileActionDisabled]}>
                  <Text style={styles.profileActionText}>{emailCodeCooldown > 0 ? `${emailCodeCooldown} 秒` : '重新发送'}</Text>
                </Pressable>
              </View>
              {!!emailHint && <Text style={[styles.profileHint, emailHint.includes('成功') && { color: success }]}>{emailHint}</Text>}
              <View style={styles.realNameActions}>
                <Pressable onPress={() => { setEmailStep(1); setEmailCode(''); setEmailHint(''); }} style={[styles.profileAction, styles.realNameRefresh, { flex: 1 }]}>
                  <Text style={styles.profileActionText}>上一步</Text>
                </Pressable>
                <Pressable disabled={!emailCode.trim() || emailBusy} onPress={bindEmail} style={[styles.profileAction, { flex: 1 }, (!emailCode.trim() || emailBusy) && styles.profileActionDisabled]}>
                  <Text style={styles.profileActionText}>{emailBusy ? '提交中…' : '确认绑定'}</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </>}
      {profileSubpage === '实名认证' && <RealNamePage
        account={account} busy={realNameBusy}
        onStart={() => { setRealName(''); setIdNumber(''); setMetaInfo(null); setConsentPrompt('realname'); }}
        onRefresh={() => void refreshRealNameStatus()}
      />}
      {profileSubpage === '关于' && <>
        <Text style={styles.profileSectionTitle}>时纪流</Text>
        <View style={styles.profileCard}>
          <View style={styles.profileRow}><Text style={styles.profileLabel}>当前版本</Text><Text style={styles.profileValue}>{APP_VERSION}</Text></View>
          {updateSupported && <Pressable disabled={appUpdateBusy} onPress={() => void checkAppUpdate()} accessibilityRole="button" accessibilityLabel="检查更新" style={[styles.profileAction, appUpdateBusy && styles.profileActionDisabled]}><Text style={styles.profileActionText}>{appUpdateBusy ? '正在检查…' : '检查更新'}</Text></Pressable>}
        </View>
      </>}
      {profileSubpage === '个人信息清单' && <><Text style={styles.profileSectionTitle}>已收集个人信息清单</Text><PrivacyDisclosureScreen kind="collected" /></>}
      {profileSubpage === '第三方共享清单' && <><Text style={styles.profileSectionTitle}>与第三方共享个人信息清单</Text><PrivacyDisclosureScreen kind="shared" /></>}
      </KeyboardAwareScrollView>
    </>}
    {tab === '待办' && !todoComposerOpen && <Pressable onPress={() => setTodoComposerOpen(true)} accessibilityRole="button" accessibilityLabel="添加待办" style={[styles.todoFab, { bottom: 20 + insets.bottom + (todoKeyboardVisible ? 0 : 68) }]}><MaterialDesignIcons name="plus" size={28} color="#ffffff" /></Pressable>}
    <Modal visible={todoComposerOpen} animationType="none" onRequestClose={closeTodoComposer}>
      <SafeAreaView style={[styles.safe, Platform.OS === 'android' && { paddingTop: NativeStatusBar.currentHeight ?? 0, paddingBottom: insets.bottom }]}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.formHeader}><Pressable disabled={todoAdding} onPress={closeTodoComposer}><Text style={styles.closeText}>取消</Text></Pressable><Text style={styles.formTitle}>{editingTodo ? '编辑待办' : '新建待办'}</Text><Pressable onPress={addTodo} disabled={todoAdding || !newTodo.trim()} accessibilityRole="button" accessibilityLabel="保存待办"><Text style={[styles.saveText, (todoAdding || !newTodo.trim()) && { opacity: 0.4 }]}>{todoAdding ? '保存中…' : '保存'}</Text></Pressable></View>
          <KeyboardAwareScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            {sharedRecognition?.kind === 'todo' && <RecognitionBanner />}
            <Text style={styles.formLabel}>待办名称 <Text style={{ color: '#d43838' }}>*</Text></Text><TextInput ref={todoInputRef} value={newTodo} onChangeText={setNewTodo} placeholder="待办名称" style={styles.formInput} multiline maxLength={TODO_TITLE_MAX_LENGTH} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={styles.formLabel}>日期和时间</Text>{todoDueAt && <Pressable onPress={() => setTodoDueAt(null)} accessibilityRole="button" accessibilityLabel="清除待办时间"><Text style={styles.helper}>清除</Text></Pressable>}</View>
            <View style={styles.dateTimeRow}><Pressable style={styles.dateTimeButton} onPress={() => { setTodoDateDraft(todoDueAt ?? new Date()); setTodoPickerStep('date'); setTodoDatePickerOpen(true); todoInputRef.current?.blur(); }} accessibilityRole="button" accessibilityLabel="选择待办日期"><Text style={styles.dateTimeCaption}>日期</Text><Text style={styles.dateTimeValue}>{todoDueAt ? formatChineseDate(todoDueAt) : '选择日期'}</Text></Pressable><Pressable style={styles.dateTimeButton} onPress={() => { setTodoDateDraft(todoDueAt ?? new Date()); setTodoPickerStep('time'); setTodoDatePickerOpen(true); todoInputRef.current?.blur(); }} accessibilityRole="button" accessibilityLabel="选择待办时间"><Text style={styles.dateTimeCaption}>时间</Text><Text style={styles.dateTimeValue}>{todoDueAt ? `${String(todoDueAt.getHours()).padStart(2, '0')}:${String(todoDueAt.getMinutes()).padStart(2, '0')}` : '选择时间'}</Text></Pressable></View>
            <Text style={styles.formLabel}>地点</Text><View style={{ flexDirection: 'row', alignItems: 'center' }}><Pressable onPress={() => { todoInputRef.current?.blur(); void requestMap('todo-picker'); }} style={[styles.formInput, { flex: 1, justifyContent: 'center' }]} accessibilityRole="button" accessibilityLabel="选择待办地点"><Text style={{ color: todoPlace ? ink : '#777777' }}>{todoPlace?.name || '选择地点'}</Text></Pressable><Pressable onPress={() => { todoInputRef.current?.blur(); void requestMap('todo-picker'); }} style={{ paddingHorizontal: 15, paddingVertical: 10 }} accessibilityRole="button" accessibilityLabel="打开地图选点"><MapGlyph /></Pressable></View>
            {todoPlace && <Pressable onPress={() => setTodoPlace(null)} accessibilityRole="button"><Text style={styles.helper}>清除地点</Text></Pressable>}
            <View style={styles.attachmentSection}><View style={styles.attachmentSectionHeader}><View><Text style={styles.attachmentSectionTitle}>附件</Text></View><Text style={styles.attachmentSectionCount}>{todoAttachments.length} / {ATTACHMENT_MAX_COUNT}</Text></View>
              <AttachmentField token={token} attachments={todoAttachments} busy={todoAttachmentBusy} progress={todoAttachmentProgress} onAddImages={() => void addTodoAttachments('images')} onTakePhoto={() => void addTodoAttachments('camera')} onAddFiles={() => void addTodoAttachments('documents')} onRemove={removeTodoAttachment} />
              <Text style={styles.attachmentSectionHint}>单个不超过 15MB · 支持图片、PDF、Office 和文本</Text></View>
          </KeyboardAwareScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
    {tab === '待办' && todoBulkSelecting ? <View style={styles.bottomNav}>
      <Pressable disabled={todoBulkDeleting} onPress={cancelTodoSelection} accessibilityRole="button" style={styles.navItem}><MaterialDesignIcons name="close" size={23} color="#777777" /><Text style={styles.navText}>取消</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !todos.length} onPress={toggleAllTodos} accessibilityRole="button" style={[styles.navItem, !todos.length && { opacity: 0.4 }]}><MaterialDesignIcons name="select-all" size={23} color="#777777" /><Text style={styles.navText}>{selectedTodoIds.size === todos.length && todos.length > 0 ? '取消全选' : '全选'}</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !selectedTodoIds.size} onPress={confirmBulkCompleteTodos} accessibilityRole="button" accessibilityLabel={`标记选中 ${selectedTodoIds.size} 条待办为已完成`} style={[styles.navItem, (todoBulkDeleting || !selectedTodoIds.size) && { opacity: 0.4 }]}><MaterialDesignIcons name="check-circle-outline" size={23} color="#777777" /><Text style={styles.navText}>完成{todoBulkSelecting && selectedTodoIds.size ? ` (${selectedTodoIds.size})` : ''}</Text></Pressable>
      <Pressable disabled={todoBulkDeleting || !selectedTodoIds.size} onPress={confirmBulkDeleteTodos} accessibilityRole="button" accessibilityLabel={`删除选中的 ${selectedTodoIds.size} 条待办`} style={[styles.navItem, (todoBulkDeleting || !selectedTodoIds.size) && { opacity: 0.4 }]}><DeleteGlyph /><Text style={[styles.navText, { color: '#c93b32' }]}>{todoBulkDeleting ? '删除中…' : `删除${selectedTodoIds.size ? ` (${selectedTodoIds.size})` : ''}`}</Text></Pressable>
    </View> : !(tab === '待办' && todoComposerOpen && todoKeyboardVisible) && (bulkSelecting ? <View style={styles.bottomNav}>
      <Pressable disabled={bulkDeleting} onPress={cancelEventSelection} accessibilityRole="button" style={styles.navItem}><MaterialDesignIcons name="close" size={23} color="#777777" /><Text style={styles.navText}>取消</Text></Pressable>
      <Pressable disabled={bulkDeleting || !visibleEvents.length} onPress={toggleAllVisibleEvents} accessibilityRole="button" style={[styles.navItem, !visibleEvents.length && { opacity: 0.4 }]}><MaterialDesignIcons name="select-all" size={23} color="#777777" /><Text style={styles.navText}>{allVisibleSelected ? '取消全选' : '全选当前'}</Text></Pressable>
      <Pressable disabled={bulkDeleting || !selectedEventIds.size} onPress={confirmBulkDelete} accessibilityRole="button" accessibilityLabel={`删除选中的 ${selectedEventIds.size} 条日程`} style={[styles.navItem, (bulkDeleting || !selectedEventIds.size) && { opacity: 0.4 }]}><DeleteGlyph /><Text style={[styles.navText, { color: '#c93b32' }]}>{bulkDeleting ? '删除中…' : `删除${selectedEventIds.size ? ` (${selectedEventIds.size})` : ''}`}</Text></Pressable>
    </View> : !editor && !isSubpageRoute && <View style={styles.bottomNav}>{(['日历', '待办', '组织', '纪灵', '我的'] as const).map(name => <Pressable key={name} onPress={() => navigateTab(name)} style={styles.navItem} hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} pressRetentionOffset={{ top: 18, bottom: 18, left: 10, right: 10 }} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} accessibilityLabel={name === '日历' ? '首页' : name}><View style={styles.navIconFrame}><ToolbarGlyph name={name === '日历' ? 'home' : name === '待办' ? 'todo' : name === '组织' ? 'organization' : name === '纪灵' ? 'chat' : 'profile'} color={tab === name ? accent : '#6b6b6b'} /></View><Text style={[styles.navText, tab === name && styles.navActive]}>{name === '日历' ? '首页' : name}</Text></Pressable>)}</View>)}
    </View>
    </KeyboardAvoidingView>

    <Modal visible={chatHistoryVisible} transparent animationType="none" statusBarTranslucent={false} onRequestClose={closeChatHistory}><View style={styles.chatDrawerBackdrop}><Animated.View style={[styles.chatDrawerPanel, { width: chatHistoryDrawerWidth, transform: [{ translateX: chatHistoryTranslateX }] }]}><SafeAreaView style={{ flex: 1, paddingTop: Platform.OS === 'android' ? 30 : 0 }}><View style={styles.chatHistoryHeader}><View><Text style={styles.chatHistoryTitle}>历史会话</Text><Text style={styles.chatHistorySubtitle}>你的纪灵对话</Text></View><Pressable onPress={closeChatHistory} hitSlop={10} style={styles.chatDrawerClose}><MaterialDesignIcons name="close" size={23} color="#242424" /></Pressable></View><Pressable onPress={() => void startNewChat()} disabled={chatSending} style={styles.chatDrawerNewButton}><ToolbarGlyph name="new" /><Text style={styles.chatDrawerNewText}>开启新会话</Text></Pressable><Text style={styles.chatHistorySectionLabel}>最近</Text>{chatHistoryLoading ? <ActivityIndicator color={accent} /> : <ScrollView showsVerticalScrollIndicator={false}>{chatConversations.length === 0 ? <Text style={styles.chatHistoryEmpty}>还没有历史会话</Text> : chatConversations.map(item => <View key={item.id} style={[styles.chatHistoryItem, item.id === activeConversationId && styles.chatHistoryItemActive]}><Pressable onPress={() => void selectChatConversation(item.id)} style={styles.chatHistoryItemMain}><Text numberOfLines={1} style={styles.chatHistoryItemTitle}>{item.title}</Text><Text style={styles.chatHistoryItemMeta}>{item.message_count} 条消息 · {new Date(item.updated_at).toLocaleDateString('zh-CN')}</Text></Pressable><Pressable onPress={() => deleteChatConversation(item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`删除会话：${item.title}`} style={styles.chatHistoryDelete}><Text style={styles.chatHistoryDeleteText}>删除</Text></Pressable></View>)}</ScrollView>}</SafeAreaView></Animated.View><Pressable style={styles.chatDrawerScrim} onPress={closeChatHistory} /></View></Modal>
<SoftwareUpdate visible={updateVisible} info={updateInfo} status={boundDownloadStatus(downloadStatus, updateInfo)} onClose={() => setUpdateVisible(false)} onStart={() => void downloadAppUpdate()} onPause={() => void pauseUpdate()} onInstall={() => void installAppUpdate()} />
    <DateTimePickerSheet target={pickerTarget} value={pickerValue} minimumDate={pickerTarget === 'recurrenceEnd' ? recurrenceEndMinimum : undefined} onChange={setPickerValue} onCancel={() => setPickerTarget(null)} onConfirm={() => { applyPickerValue(pickerValue); setPickerTarget(null); }} />
    <RealNameDialogs state={profileController} screenWidth={screenWidth} statusBarOffset={statusBarOffset} />
    <ImageDraftChoice visible={imageChoiceVisible} onClose={() => setImageChoiceVisible(false)} onSelect={(kind, source) => { setTimeout(() => { void imageRecognition.start(kind, source); }, 350); }} />
    <DateTimePickerSheet
      title={todoPickerStep === 'date' ? '选择日期' : '选择时间'}
      target={todoDatePickerOpen ? (todoPickerStep === 'date' ? 'startDate' : 'startTime') : null}
      value={todoDateDraft}
      onChange={setTodoDateDraft}
      onCancel={() => setTodoDatePickerOpen(false)}
      onConfirm={() => { if (todoPickerStep === 'date') { setTodoPickerStep('time'); return; } setTodoDueAt(todoDateDraft); setTodoDatePickerOpen(false); setTimeout(() => todoInputRef.current?.focus(), 80); }}
    />
    {todoMapOpen && <MapPicker visible onClose={() => { setTodoMapOpen(false); setTimeout(() => todoInputRef.current?.focus(), 80); }} onPick={value => setTodoPlace(value)} />}
    {mapVisible && <MapPicker visible onClose={() => setMapVisible(false)} onPick={value => { setPlace(value); setPlaceText(value.name); setPlaceSearchOpen(false); setPlaceSearching(false); setPlaceSearchComplete(false); }} />}
    <Modal visible={legalPage !== null} animationType="none" statusBarTranslucent={Platform.OS === 'android'} onRequestClose={closeLegalPage}>
      <SafeAreaView style={[styles.legalWebSafe, { paddingTop: Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 24 : 0 }]}>
        <View style={styles.legalWebHeader}><Pressable onPress={closeLegalPage} hitSlop={10} style={styles.legalWebBack}><MaterialDesignIcons name="chevron-left" size={27} color="#242424" /></Pressable><Text style={styles.legalWebTitle}>{legalPage ? LEGAL_PAGE_TITLES[legalPage] : ''}</Text><View style={styles.legalWebBack} /></View>
        {legalPage && <PageTransition routeKey={`legal-${legalPage}`} direction="forward" screenWidth={screenWidth} style={{ flex: 1 }}><LegalWebView key={legalPage} url={LEGAL_PAGE_URLS[legalPage]} /></PageTransition>}
      </SafeAreaView>
    </Modal>
    <Modal visible={consentPrompt !== null} transparent animationType="fade" onRequestClose={() => setConsentPrompt(null)}>
      <View style={styles.promptBackdrop}><Pressable style={StyleSheet.absoluteFill} onPress={() => setConsentPrompt(null)} /><View style={styles.promptCard}>
        <View style={[styles.promptEyebrow, consentPrompt === 'realname' && styles.dangerEyebrow]}><Text style={[styles.promptEyebrowText, consentPrompt === 'realname' && styles.dangerText]}>{consentPrompt === 'map' ? '地图服务' : '敏感个人信息'}</Text></View>
        <Text style={styles.promptTitle}>{consentPrompt === 'map' ? '使用高德地图' : '实名认证单独授权'}</Text>
        <Text style={styles.promptBody}>{consentPrompt === 'map' ? '地图和地点搜索由北京高德图强科技有限公司提供。搜索词及你选择的地点坐标会发送给高德，用于地图和地点搜索。打开地图时可授权获取当前位置并用于地图定位；拒绝定位仍可搜索或手动选点。' : '为核验身份，你的姓名、身份证号码和认证设备信息会提交给时纪流运营主体及阿里云智能核身；认证过程中可能处理人脸图像或视频。实名认证为可选功能，不影响日历和待办。'}</Text>
        <Text onPress={openPrivacyFromPrompt} style={styles.promptLink}>查看隐私政策</Text>
        <View style={styles.promptActions}><Pressable style={styles.promptSecondary} onPress={() => setConsentPrompt(null)}><Text style={styles.promptSecondaryText}>{consentPrompt === 'map' ? '暂不使用' : '暂不认证'}</Text></Pressable><Pressable style={styles.promptPrimary} onPress={() => { const prompt = consentPrompt; setConsentPrompt(null); if (prompt === 'map') { void mapConsent.accept().then(() => { if (mapEntry === 'calendar-picker') setMapVisible(true); else if (mapEntry === 'calendar-search') setPlaceSearchOpen(true); else setTodoMapOpen(true); }); } else if (prompt === 'realname') setRealNameModal(true); }}><Text style={styles.promptPrimaryText}>{consentPrompt === 'map' ? '同意并继续' : '同意并认证'}</Text></Pressable></View>
      </View></View>
    </Modal>
    <Modal visible={deletePromptVisible} transparent animationType="fade" onRequestClose={() => { if (!deleteBusy) setDeletePromptVisible(false); }}>
      <View style={styles.promptBackdrop}><Pressable style={StyleSheet.absoluteFill} onPress={() => !deleteBusy && setDeletePromptVisible(false)} /><View style={styles.promptCard}>
        <View style={[styles.promptEyebrow, styles.dangerEyebrow]}><Text style={[styles.promptEyebrowText, styles.dangerText]}>不可撤销操作</Text></View>
        <Text style={styles.promptTitle}>确认注销账号？</Text><Text style={styles.promptBody}>账号及关联的日程、待办、邮箱绑定和实名认证资料将被删除。注销后无法恢复，依法需保留的记录除外。</Text>
        <View style={styles.promptActions}><Pressable disabled={deleteBusy} style={styles.promptSecondary} onPress={() => setDeletePromptVisible(false)}><Text style={styles.promptSecondaryText}>再想想</Text></Pressable><Pressable disabled={deleteBusy} style={[styles.promptDanger, deleteBusy && styles.profileActionDisabled]} onPress={() => void confirmAccountDeletion()}><Text style={styles.promptDangerText}>{deleteBusy ? '处理中…' : '确认注销'}</Text></Pressable></View>
      </View></View>
    </Modal>
  </SafeAreaView>;
}
