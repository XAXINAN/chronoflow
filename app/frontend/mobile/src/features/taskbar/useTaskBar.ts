import { notificationPermissionGranted } from './permissionStatus';
import { syncTaskToSystemCalendar } from '../calendar/systemCalendar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { useAppDialog } from '../../shared/components/AppDialog';
import { ApiError } from '../../shared/services/api';
import { completeTodo } from '../../shared/services/todos';
import {
  TASK_BAR_BATTERY_HINT_KEY,
  TASK_BAR_BACKGROUND_SETTINGS_KEY,
  TASK_BAR_DESKTOP_KEY,
  TASK_BAR_ENABLED_KEY,
  TASK_BAR_STATUS_KEY,
} from '../../shared/services/storageKeys';
import type { EventItem, GroupEventItem, GroupTodoItem, TodoItem } from '../../shared/models/api';
import { setGroupTodoCompleted } from '../groups/groupService';
import { buildTaskBarPayload, summarizeTaskBarPayload } from './model';
import {
  ackTaskBarCompletions,
  canDrawTaskBarOverlay,
  clearTaskBar,
  getTaskBarDisplayModes,
  getTaskBarLockScreenPrivacy,
  hasTaskBarUsageAccess,
  isTaskBarIgnoringBatteryOptimizations,
  isTaskBarOverlayRunning,
  openTaskBarBackgroundSettings,
  readPendingTaskBarCompletions,
  requestTaskBarIgnoreBatteryOptimizations,
  requestTaskBarOverlayPermission,
  requestTaskBarUsageAccess,
  setTaskBarDisplayModes,
  setTaskBarKeepAliveEnabled,
  setTaskBarLockScreenPrivacy,
  startTaskBarOverlay,
  stopTaskBarOverlay,
  taskBarNativeAvailable,
  updateTaskBar,
} from './native';
import type { PendingTaskBarCompletion } from './native';

const ENABLED_KEY = TASK_BAR_ENABLED_KEY;
const DESKTOP_KEY = TASK_BAR_DESKTOP_KEY;
const STATUS_KEY = TASK_BAR_STATUS_KEY;
const appEnabledKey = (userId: number) => `${ENABLED_KEY}-${userId}`;
const appDesktopKey = (userId: number) => `${DESKTOP_KEY}-${userId}`;
const appStatusKey = (userId: number) => `${STATUS_KEY}-${userId}`;
const SHUTDOWN_FLUSH_TIMEOUT_MS = 2_500;

type Options = {
  token: string | null;
  userId: number | undefined;
  events: ReadonlyArray<EventItem>;
  todos: ReadonlyArray<TodoItem>;
  groupEvents: ReadonlyArray<GroupEventItem>;
  groupTodos: ReadonlyArray<GroupTodoItem>;
  reload: (token: string) => Promise<void>;
};

export type TaskBarShutdown = (options?: { preservePreferences?: boolean }) => Promise<void>;

async function notificationPermissionState(request: boolean) {
  const current = await Notifications.getPermissionsAsync();
  if (notificationPermissionGranted(current)) return { granted: true, canAskAgain: current.canAskAgain };
  if (!request) return { granted: false, canAskAgain: current.canAskAgain };
  const next = await Notifications.requestPermissionsAsync();
  return { granted: notificationPermissionGranted(next), canAskAgain: next.canAskAgain };
}

async function notificationPermission(request: boolean) {
  return (await notificationPermissionState(request)).granted;
}

async function settleWithin(promise: Promise<unknown>, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      promise,
      new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function useTaskBar({ token, userId, events, todos, groupEvents, groupTodos, reload }: Options) {
  const Alert = useAppDialog();
  const [desktopEnabled, setDesktopEnabledState] = useState(false);
  const [statusEnabled, setStatusEnabledState] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [overlayPermission, setOverlayPermission] = useState(false);
  const [usageAccess, setUsageAccess] = useState(false);
  const [notificationsAllowed, setNotificationsAllowed] = useState(false);
  const [batteryOptimizationIgnored, setBatteryOptimizationIgnored] = useState(false);
  const [backgroundSettingsConfirmed, setBackgroundSettingsConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [lockScreenHideTitles, setLockScreenHideTitles] = useState(false);
  const [pendingItems, setPendingItems] = useState<PendingTaskBarCompletion[]>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const desktopEnabledRef = useRef(false);
  const statusEnabledRef = useRef(false);
  const enabledRef = useRef(false);
  const stoppedByUserRef = useRef(false);
  const busyRef = useRef(false);
  const flushPromiseRef = useRef<Promise<void> | null>(null);
  const failureNoticeRef = useRef('');
  const pendingPermissionRef = useRef<'desktop' | 'status' | null>(null);
  const pendingPermissionLeftAppRef = useRef(false);
  const pendingBackgroundSettingsRef = useRef(false);
  const pendingBackgroundSettingsLeftAppRef = useRef(false);
  const batteryHintCheckedRef = useRef(false);
  const setDesktopModeRef = useRef<(next: boolean) => Promise<boolean>>(async () => false);
  const setStatusModeRef = useRef<(next: boolean) => Promise<boolean>>(async () => false);
  const enabled = desktopEnabled || statusEnabled;

  useEffect(() => {
    void AsyncStorage.getItem(TASK_BAR_BACKGROUND_SETTINGS_KEY)
      .then(value => setBackgroundSettingsConfirmed(value === '1'))
      .catch(() => undefined);
  }, []);

  const armPendingPermission = useCallback((kind: 'desktop' | 'status') => {
    pendingPermissionRef.current = kind;
    pendingPermissionLeftAppRef.current = false;
  }, []);

  const clearPendingPermission = useCallback(() => {
    pendingPermissionRef.current = null;
    pendingPermissionLeftAppRef.current = false;
  }, []);

  const applyModes = useCallback((desktop: boolean, status: boolean) => {
    desktopEnabledRef.current = desktop;
    statusEnabledRef.current = status;
    enabledRef.current = desktop || status;
    setDesktopEnabledState(desktop);
    setStatusEnabledState(status);
  }, []);

  const persistModes = useCallback(async (desktop: boolean, status: boolean) => {
    if (userId == null) return;
    await Promise.all([
      AsyncStorage.setItem(appEnabledKey(userId), desktop || status ? '1' : '0'),
      AsyncStorage.setItem(appDesktopKey(userId), desktop ? '1' : '0'),
      AsyncStorage.setItem(appStatusKey(userId), status ? '1' : '0'),
    ]).catch(() => undefined);
  }, [userId]);

  const payload = useMemo(() => buildTaskBarPayload({
    events,
    todos,
    groupEvents,
    groupTodos,
    currentUserId: userId ?? null,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
  }), [events, groupEvents, groupTodos, todos, userId]);

  const refreshPermissions = useCallback(async () => {
    if (!taskBarNativeAvailable) {
      setOverlayPermission(false);
      setUsageAccess(false);
      setNotificationsAllowed(false);
      setBatteryOptimizationIgnored(false);
      setLockScreenHideTitles(false);
      return;
    }
    const [overlay, usage, notification, batteryIgnored, isRunning, hideTitles] = await Promise.all([
      canDrawTaskBarOverlay(),
      hasTaskBarUsageAccess(),
      notificationPermission(false),
      isTaskBarIgnoringBatteryOptimizations(),
      isTaskBarOverlayRunning(),
      getTaskBarLockScreenPrivacy().catch(() => false),
    ]);
    setOverlayPermission(overlay);
    setUsageAccess(usage);
    setNotificationsAllowed(notification);
    setBatteryOptimizationIgnored(batteryIgnored);
    setRunning(isRunning);
    setLockScreenHideTitles(hideTitles);
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    const granted = await notificationPermission(true);
    setNotificationsAllowed(granted);
    return granted;
  }, []);

  const requestOverlayPermission = useCallback(async () => {
    const requested = await requestTaskBarOverlayPermission();
    if (requested) setOverlayPermission(await canDrawTaskBarOverlay());
    return requested;
  }, []);

  const requestUsagePermission = useCallback(async () => {
    const requested = await requestTaskBarUsageAccess();
    if (requested) setUsageAccess(await hasTaskBarUsageAccess());
    return requested;
  }, []);

  const requestBatteryOptimizationSetting = useCallback(async () => {
    const requested = await requestTaskBarIgnoreBatteryOptimizations();
    if (requested && taskBarNativeAvailable) {
      setBatteryOptimizationIgnored(await isTaskBarIgnoringBatteryOptimizations().catch(() => false));
    }
    return requested;
  }, []);

  const requestBackgroundSettings = useCallback(async () => {
    const opened = await openTaskBarBackgroundSettings();
    if (opened) {
      pendingBackgroundSettingsRef.current = true;
      pendingBackgroundSettingsLeftAppRef.current = false;
    }
    return opened;
  }, []);

  const ensureKeepAlive = useCallback(async () => {
    if (!taskBarNativeAvailable) return;
    await setTaskBarKeepAliveEnabled(true).catch(() => undefined);
  }, []);

  const maybePromptBatteryHint = useCallback(async () => {
    if (!taskBarNativeAvailable || batteryHintCheckedRef.current) return;
    batteryHintCheckedRef.current = true;
    try {
      const ignored = await isTaskBarIgnoringBatteryOptimizations().catch(() => false);
      setBatteryOptimizationIgnored(ignored);
      if (ignored) return;
      const shown = await AsyncStorage.getItem(TASK_BAR_BATTERY_HINT_KEY).catch(() => null);
      if (shown === '1') return;
      await AsyncStorage.setItem(TASK_BAR_BATTERY_HINT_KEY, '1').catch(() => undefined);
      Alert.alert(
        '建议完成后台保活设置',
        '关闭电池优化并允许本机后台运行，可以减少任务条被系统清理。',
        [
          { text: '稍后', style: 'cancel' },
          {
            text: '去设置',
            onPress: () => {
              void requestBatteryOptimizationSetting().catch(error => {
                Alert.alert('无法打开电池优化设置', error instanceof Error ? error.message : '请手动进入系统设置。');
              });
            },
          },
        ],
      );
    } catch {
      // 保活建议失败不应影响任务条正常开启。
    }
  }, [Alert, requestBatteryOptimizationSetting]);

  const showMissingPermissionReminder = useCallback((kind: 'overlay' | 'notification') => {
    if (kind === 'overlay') {
      Alert.alert(
        '缺少悬浮窗权限',
        '桌面悬浮条暂时无法显示。授权后可以重新开启。',
        [
          { text: '稍后', style: 'cancel' },
          {
            text: '去授权',
            onPress: () => {
              armPendingPermission('desktop');
              void requestOverlayPermission().catch(error => {
                clearPendingPermission();
                Alert.alert('无法打开权限设置', error instanceof Error ? error.message : '请手动进入系统设置授权。');
              });
            },
          },
        ],
      );
      return;
    }
    Alert.alert(
      '缺少通知权限',
      '状态栏与锁屏任务卡暂时无法显示。授权后可以重新开启。',
      [
        { text: '稍后', style: 'cancel' },
        {
          text: '去授权',
          onPress: () => {
            void (async () => {
              const state = await notificationPermissionState(true).catch(() => ({ granted: false, canAskAgain: false }));
              if (state.granted) {
                setNotificationsAllowed(true);
                await setStatusModeRef.current(true);
                return;
              }
              if (!state.canAskAgain) {
                armPendingPermission('status');
                await Linking.openSettings().catch(() => {
                  clearPendingPermission();
                  Alert.alert('无法打开系统设置', '请手动进入系统设置开启通知权限。');
                });
              }
            })();
          },
        },
      ],
    );
  }, [Alert, armPendingPermission, clearPendingPermission, requestOverlayPermission]);

  const sync = useCallback(async () => {
    if (stoppedByUserRef.current || !enabledRef.current || !token || userId == null || !taskBarNativeAvailable) return;
    const modes = await getTaskBarDisplayModes().catch(() => null);
    if (modes?.userStopped) {
      stoppedByUserRef.current = true;
      applyModes(false, false);
      await persistModes(false, false);
      setRunning(false);
      return;
    }
    await updateTaskBar(payload);
    setLastUpdatedAt(Date.now());
    // 原生端会按当前入口判断：仅状态栏/锁屏不需要悬浮窗权限也会启动服务。
    const started = await startTaskBarOverlay(false);
    setRunning(started);
  }, [applyModes, payload, persistModes, token, userId]);

  const flushCompletions = useCallback((notifyFailure = true) => {
    if (!token) return Promise.resolve();
    // 同一时刻只允许一个提交任务。关闭开关或退出登录必须等待正在进行的提交，
    // 否则 clearTaskBar 可能先清掉队列，用户刚在悬浮条上勾掉的待办就丢了。
    if (flushPromiseRef.current) return flushPromiseRef.current;
    const task = (async () => {
      const pending = await readPendingTaskBarCompletions();
      setPendingItems(pending);
      if (!pending.length) {
        failureNoticeRef.current = '';
        return;
      }
      const acknowledged: string[] = [];
      let changed = false;
      let failed = 0;
      for (const item of pending) {
        try {
          if (item.source === 'group') {
            if (item.kind !== 'todo') { acknowledged.push(item.key); continue; }
            await setGroupTodoCompleted(token, item.id, true);
          } else if (item.source === 'personal') {
            const updated = await completeTodo(token, item.id);
            await syncTaskToSystemCalendar(updated);
          } else {
            acknowledged.push(item.key);
            continue;
          }
          acknowledged.push(item.key);
          changed = true;
        } catch (error) {
          // 404 说明事项已经被删除，继续保留队列只会永远重试。
          if (error instanceof ApiError && error.status === 404) {
            acknowledged.push(item.key);
          } else {
            failed += 1;
          }
        }
      }
      const notifyRemaining = (remaining: PendingTaskBarCompletion[]) => {
        if (!remaining.length) {
          failureNoticeRef.current = '';
          return;
        }
        const signature = remaining.map(item => item.key).sort().join(',');
        if (!notifyFailure || failureNoticeRef.current === signature) return;
        failureNoticeRef.current = signature;
        Alert.alert(
          '任务条勾选尚未同步',
          `有 ${remaining.length} 项勾选记录已保存在本机。请检查网络后到任务条设置中重试，也可以在任务条或通知栏里点“撤销”。`,
        );
      };
      try {
        if (changed) await reload(token);
        // 先把最新快照拉回来，再确认本地队列。否则 reload 失败时队列已清空，
        // 旧快照会让刚勾掉的待办在悬浮条上重新出现。
        if (acknowledged.length) await ackTaskBarCompletions(acknowledged);
      } catch (error) {
        const remaining = await readPendingTaskBarCompletions().catch(() => pending);
        setPendingItems(remaining);
        if (failed > 0 || remaining.length) notifyRemaining(remaining);
        throw error;
      }
      const remaining = await readPendingTaskBarCompletions().catch(() =>
        pending.filter(item => !acknowledged.includes(item.key)));
      setPendingItems(remaining);
      if (failed > 0 || remaining.length) notifyRemaining(remaining);
    })();
    flushPromiseRef.current = task;
    void task.finally(() => {
      if (flushPromiseRef.current === task) flushPromiseRef.current = null;
    }).catch(() => undefined);
    return task;
  }, [Alert, reload, token]);

  /** 退出账号、会话失效或用户关闭任务条时唯一的清理入口。 */
  const shutdown = useCallback<TaskBarShutdown>(async ({ preservePreferences = false } = {}) => {
    clearPendingPermission();
    stoppedByUserRef.current = true;
    if (!preservePreferences) await persistModes(false, false);
    applyModes(false, false);
    setRunning(false);
    // 先尽力提交用户在原生界面上的勾选，再停止服务并清空账号相关的本地队列。
    await settleWithin(flushCompletions().catch(() => undefined), SHUTDOWN_FLUSH_TIMEOUT_MS);
    if (taskBarNativeAvailable) {
      await stopTaskBarOverlay().catch(() => undefined);
      await clearTaskBar().catch(() => undefined);
    }
    setPendingItems([]);
    setLastUpdatedAt(null);
  }, [applyModes, clearPendingPermission, flushCompletions, persistModes]);

  // 读取两个显示入口；按账号保留偏好，并兼容旧版单开关。
  useEffect(() => {
    let active = true;
    setReady(false);
    if (userId == null || Platform.OS !== 'android') {
      stoppedByUserRef.current = false;
      applyModes(false, false);
      setPendingItems([]);
      setLockScreenHideTitles(false);
      setLastUpdatedAt(null);
      setRunning(false);
      setReady(true);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const [legacy, storedDesktop, storedStatus, modes] = await Promise.all([
          AsyncStorage.getItem(appEnabledKey(userId)),
          AsyncStorage.getItem(appDesktopKey(userId)),
          AsyncStorage.getItem(appStatusKey(userId)),
          taskBarNativeAvailable ? getTaskBarDisplayModes() : Promise.resolve(null),
        ]);
        if (!active) return;
        if (modes?.userStopped) {
          stoppedByUserRef.current = true;
          applyModes(false, false);
          await persistModes(false, false);
          setReady(true);
          return;
        }
        stoppedByUserRef.current = false;
        let desktop = false;
        let status = false;
        if (modes?.configured) {
          desktop = modes.desktopEnabled;
          status = modes.statusEnabled;
          // 旧版开启但原生尚未迁移时，保持用户原来的“两个入口都开”的体验。
          if (!desktop && !status && storedDesktop === null && storedStatus === null && legacy === '1') {
            desktop = true;
            status = true;
            await setTaskBarDisplayModes(true, true, false).catch(() => false);
          }
        } else if (storedDesktop !== null || storedStatus !== null) {
          desktop = storedDesktop === '1';
          status = storedStatus === '1';
          if (taskBarNativeAvailable) await setTaskBarDisplayModes(desktop, status, false).catch(() => false);
        } else if (legacy === '1') {
          desktop = true;
          status = true;
          if (taskBarNativeAvailable) await setTaskBarDisplayModes(true, true, false).catch(() => false);
        }
        if (!active) return;
        applyModes(desktop, status);
        await persistModes(desktop, status);
        if (desktop || status) await ensureKeepAlive();
        if (!desktop && !status && modes?.running) {
          await stopTaskBarOverlay().catch(() => undefined);
          await clearTaskBar().catch(() => undefined);
        }
        setReady(true);
      } catch {
        if (active) {
          applyModes(false, false);
          setReady(true);
        }
      }
    })();
    return () => { active = false; };
  }, [applyModes, ensureKeepAlive, persistModes, userId]);

  // 数据变化 -> 只更新快照；服务是否启动由权限和开关决定。
  useEffect(() => {
    if (!ready) return;
    void sync().catch(() => undefined);
  }, [ready, sync]);

  // App 回前台或原生手势/通知入口改变时，对账两个显示入口、权限与待同步勾选。
  useEffect(() => {
    if (!ready || !token || userId == null) return;
    const reconcile = async (flush: boolean, fromResume = false) => {
      if (busyRef.current) return;
      if (flush) await refreshPermissions().catch(() => undefined);
      if (fromResume && pendingPermissionRef.current) {
        const pending = pendingPermissionRef.current;
        clearPendingPermission();
        if (pending === 'desktop') {
          const granted = await canDrawTaskBarOverlay();
          if (granted) await setDesktopModeRef.current(true);
          else showMissingPermissionReminder('overlay');
        } else {
          const granted = await notificationPermission(false);
          if (granted) {
            setNotificationsAllowed(true);
            await setStatusModeRef.current(true);
          } else {
            showMissingPermissionReminder('notification');
          }
        }
        return;
      }
      const modes = await getTaskBarDisplayModes().catch(() => null);
      if (!modes) return;
      if (modes.userStopped) {
        if (desktopEnabledRef.current || statusEnabledRef.current) await shutdown();
        else setRunning(false);
        return;
      }
      stoppedByUserRef.current = false;
      if (modes.desktopEnabled !== desktopEnabledRef.current || modes.statusEnabled !== statusEnabledRef.current) {
        applyModes(modes.desktopEnabled, modes.statusEnabled);
        await persistModes(modes.desktopEnabled, modes.statusEnabled);
      }
      setRunning(modes.running);
      if (flush) {
        await flushCompletions().catch(() => undefined);
        await sync().catch(() => undefined);
      }
    };
    const checkNativeState = () => {
      if (AppState.currentState !== 'active') return;
      if (pendingPermissionRef.current && pendingPermissionLeftAppRef.current) {
        void reconcile(true, true);
        return;
      }
      void reconcile(false);
    };
    const handleActive = (fromResume = false) => {
      void reconcile(true, fromResume);
    };
    handleActive(false);
    // 原生悬浮条滑动关闭、通知卡片删除时只改动对应入口，前台低频对账一次即可同步 UI。
    const modePoll = setInterval(checkNativeState, 1_200);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background' || state === 'inactive') {
        if (pendingPermissionRef.current) pendingPermissionLeftAppRef.current = true;
        if (pendingBackgroundSettingsRef.current) pendingBackgroundSettingsLeftAppRef.current = true;
        return;
      }
      if (state === 'active') {
        if (pendingBackgroundSettingsRef.current && pendingBackgroundSettingsLeftAppRef.current) {
          pendingBackgroundSettingsRef.current = false;
          pendingBackgroundSettingsLeftAppRef.current = false;
          Alert.alert(
            '本机后台设置',
            '已在本机后台管理中允许时纪流后台运行吗？',
            [
              {
                text: '还没设置',
                style: 'cancel',
                onPress: () => {
                  setBackgroundSettingsConfirmed(false);
                  void AsyncStorage.removeItem(TASK_BAR_BACKGROUND_SETTINGS_KEY).catch(() => undefined);
                },
              },
              {
                text: '已完成',
                onPress: () => {
                  setBackgroundSettingsConfirmed(true);
                  void AsyncStorage.setItem(TASK_BAR_BACKGROUND_SETTINGS_KEY, '1').catch(() => undefined);
                },
              },
            ],
          );
        }
        handleActive(pendingPermissionRef.current !== null && pendingPermissionLeftAppRef.current);
      }
    });
    return () => {
      clearInterval(modePoll);
      subscription.remove();
    };
  }, [Alert, applyModes, clearPendingPermission, flushCompletions, persistModes, ready, refreshPermissions, showMissingPermissionReminder, shutdown, sync, token, userId]);

  const setDesktopMode = useCallback(async (next: boolean) => {
    if (!taskBarNativeAvailable || userId == null) return false;
    if (!next && !statusEnabledRef.current) {
      await shutdown();
      return true;
    }
    setBusy(true);
    busyRef.current = true;
    stoppedByUserRef.current = false;
    try {
      if (next) {
        const overlay = await canDrawTaskBarOverlay();
        // 只请求桌面悬浮条需要的权限；通知权限由状态栏/锁屏入口单独管理。
        if (!overlay) {
          armPendingPermission('desktop');
          try {
            await requestOverlayPermission();
          } catch (error) {
            clearPendingPermission();
            Alert.alert('无法打开权限设置', error instanceof Error ? error.message : '请手动进入系统设置授权。');
          }
          return false;
        }
        await ensureKeepAlive();
      } else {
        clearPendingPermission();
      }
      const status = statusEnabledRef.current;
      const saved = await setTaskBarDisplayModes(next, status, true);
      if (!saved) throw new Error('任务条设置未能保存，请稍后重试。');
      applyModes(next, status);
      await persistModes(next, status);
      await updateTaskBar(payload);
      setLastUpdatedAt(Date.now());
      setRunning(await isTaskBarOverlayRunning());
      await refreshPermissions();
      if (next) await maybePromptBatteryHint();
      return true;
    } catch (error) {
      clearPendingPermission();
      Alert.alert('桌面任务条设置失败', error instanceof Error ? error.message : '请稍后重试。');
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [Alert, applyModes, armPendingPermission, clearPendingPermission, ensureKeepAlive, maybePromptBatteryHint, payload, persistModes, refreshPermissions, requestOverlayPermission, shutdown, userId]);

  const setStatusMode = useCallback(async (next: boolean) => {
    if (!taskBarNativeAvailable || userId == null) return false;
    if (!next && !desktopEnabledRef.current) {
      await shutdown();
      return true;
    }
    setBusy(true);
    busyRef.current = true;
    stoppedByUserRef.current = false;
    try {
      if (next) {
        const granted = await requestNotificationPermission();
        if (!granted) {
          showMissingPermissionReminder('notification');
          return false;
        }
        await ensureKeepAlive();
      } else {
        clearPendingPermission();
      }
      const desktop = desktopEnabledRef.current;
      const saved = await setTaskBarDisplayModes(desktop, next, true);
      if (!saved) throw new Error('任务条设置未能保存，请稍后重试。');
      applyModes(desktop, next);
      await persistModes(desktop, next);
      await updateTaskBar(payload);
      setLastUpdatedAt(Date.now());
      setRunning(await isTaskBarOverlayRunning());
      await refreshPermissions();
      if (next) await maybePromptBatteryHint();
      return true;
    } catch (error) {
      clearPendingPermission();
      Alert.alert('状态栏与锁屏设置失败', error instanceof Error ? error.message : '请稍后重试。');
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [Alert, applyModes, clearPendingPermission, ensureKeepAlive, maybePromptBatteryHint, payload, persistModes, refreshPermissions, requestNotificationPermission, showMissingPermissionReminder, shutdown, userId]);

  useEffect(() => {
    setDesktopModeRef.current = setDesktopMode;
    setStatusModeRef.current = setStatusMode;
  }, [setDesktopMode, setStatusMode]);

  const restartTaskBar = useCallback(async () => {
    if (!taskBarNativeAvailable || !enabledRef.current) return false;
    setBusy(true);
    busyRef.current = true;
    stoppedByUserRef.current = false;
    try {
      await updateTaskBar(payload);
      setLastUpdatedAt(Date.now());
      const started = await startTaskBarOverlay(true);
      setRunning(started);
      await refreshPermissions();
      if (!started) {
        Alert.alert(
          '任务条未能启动',
          desktopEnabledRef.current && !statusEnabledRef.current
            ? '请先开启桌面悬浮条的悬浮窗权限，并检查系统是否限制了后台运行。'
            : '请检查通知权限以及系统是否限制了后台运行。',
        );
      }
      return started;
    } catch (error) {
      Alert.alert('重启任务条失败', error instanceof Error ? error.message : '请稍后重试。');
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [Alert, payload, refreshPermissions]);

  const setLockScreenPrivacy = useCallback(async (hideTitles: boolean) => {
    if (!taskBarNativeAvailable) return false;
    try {
      const saved = await setTaskBarLockScreenPrivacy(hideTitles);
      if (saved) setLockScreenHideTitles(hideTitles);
      return saved;
    } catch (error) {
      Alert.alert('保存锁屏设置失败', error instanceof Error ? error.message : '请稍后重试。');
      return false;
    }
  }, [Alert]);

  const retryPendingCompletions = useCallback(async () => {
    if (!taskBarNativeAvailable) return;
    const previousNotice = failureNoticeRef.current;
    await flushCompletions(false).catch(() => undefined);
    const remaining = await readPendingTaskBarCompletions().catch(() => []);
    setPendingItems(remaining);
    if (!remaining.length) {
      failureNoticeRef.current = '';
      Alert.alert('同步完成', '任务条里的勾选已经同步到时纪流。');
      return;
    }
    if (failureNoticeRef.current === previousNotice) {
      Alert.alert(
        '仍有待同步事项',
        `还有 ${remaining.length} 项未同步。请检查网络后重试，或在任务条或通知栏里点“撤销”。`,
      );
    }
  }, [Alert, flushCompletions]);

  const pendingKeys = useMemo(() => new Set(pendingItems.map(item => item.key)), [pendingItems]);
  const summary = summarizeTaskBarPayload(payload.items, pendingKeys, Date.now());

  return {
    available: taskBarNativeAvailable,
    ready,
    enabled,
    desktopEnabled,
    statusEnabled,
    busy,
    running,
    overlayPermission,
    usageAccess,
    notificationsAllowed,
    batteryOptimizationIgnored,
    backgroundSettingsConfirmed,
    lockScreenHideTitles,
    itemCount: summary.total,
    summary,
    pendingCount: pendingItems.length,
    lastUpdatedAt,
    setDesktopEnabled: setDesktopMode,
    setStatusEnabled: setStatusMode,
    setLockScreenPrivacy,
    retryPendingCompletions,
    shutdown,
    requestOverlayPermission,
    requestUsagePermission,
    requestNotificationPermission,
    requestBatteryOptimizationSetting,
    requestBackgroundSettings,
    refreshPermissions,
    restart: restartTaskBar,
  };
}
