import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { api, ApiError } from '../../shared/services/api';
import type { EventItem, TodoItem } from '../../shared/models/api';
import type { OrganizationContent } from '../organizations/organizationCalendar';
import { removeSystemCalendarTask } from '../calendar/systemCalendar';
import { buildTaskBarPayload } from './model';
import {
  ackTaskBarCompletions,
  canDrawTaskBarOverlay,
  clearTaskBar,
  consumeTaskBarUserStopped,
  hasTaskBarUsageAccess,
  isTaskBarOverlayRunning,
  readPendingTaskBarCompletions,
  requestTaskBarOverlayPermission,
  requestTaskBarUsageAccess,
  startTaskBarOverlay,
  stopTaskBarOverlay,
  taskBarNativeAvailable,
  updateTaskBar,
} from './native';

const ENABLED_KEY = 'chronoflow-taskbar-enabled-v1';
const appEnabledKey = (userId: number) => `${ENABLED_KEY}-${userId}`;
const SHUTDOWN_FLUSH_TIMEOUT_MS = 2_500;

type Options = {
  token: string | null;
  userId: number | undefined;
  events: ReadonlyArray<EventItem>;
  todos: ReadonlyArray<TodoItem>;
  organizationItems: ReadonlyArray<OrganizationContent>;
  reload: (token: string) => Promise<void>;
};

async function notificationPermission(request: boolean) {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!request) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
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

export function useTaskBar({ token, userId, events, todos, organizationItems, reload }: Options) {
  const [enabled, setEnabledState] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [overlayPermission, setOverlayPermission] = useState(false);
  const [usageAccess, setUsageAccess] = useState(false);
  const [notificationsAllowed, setNotificationsAllowed] = useState(false);
  const [running, setRunning] = useState(false);
  const enabledRef = useRef(false);
  const stoppedByUserRef = useRef(false);
  const flushPromiseRef = useRef<Promise<void> | null>(null);

  const setEnabled = useCallback((value: boolean) => {
    enabledRef.current = value;
    setEnabledState(value);
  }, []);

  const payload = useMemo(() => buildTaskBarPayload({
    events,
    todos,
    organizationItems,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
  }), [events, todos, organizationItems]);

  const refreshPermissions = useCallback(async () => {
    if (!taskBarNativeAvailable) {
      setOverlayPermission(false);
      setUsageAccess(false);
      setNotificationsAllowed(false);
      return;
    }
    const [overlay, usage, notification, isRunning] = await Promise.all([
      canDrawTaskBarOverlay(),
      hasTaskBarUsageAccess(),
      notificationPermission(false),
      isTaskBarOverlayRunning(),
    ]);
    setOverlayPermission(overlay);
    setUsageAccess(usage);
    setNotificationsAllowed(notification);
    setRunning(isRunning);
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

  const sync = useCallback(async () => {
    if (stoppedByUserRef.current || !enabledRef.current || !token || userId == null || !taskBarNativeAvailable) return;
    await updateTaskBar(payload);
    if (await canDrawTaskBarOverlay()) {
      setOverlayPermission(true);
      const started = await startTaskBarOverlay();
      setRunning(started);
    }
  }, [payload, token, userId]);

  const flushCompletions = useCallback(() => {
    if (!token) return Promise.resolve();
    // 同一时刻只允许一个提交任务。关闭开关或退出登录必须等待正在进行的提交，
    // 否则 clearTaskBar 可能先清掉队列，用户刚在悬浮条上勾掉的待办就丢了。
    if (flushPromiseRef.current) return flushPromiseRef.current;
    const task = (async () => {
      const pending = await readPendingTaskBarCompletions();
      if (!pending.length) return;
      const acknowledged: string[] = [];
      let changed = false;
      for (const item of pending) {
        try {
          if (item.source === 'personal') {
            await api(`/todos/${item.id}`, token, { method: 'PATCH', body: JSON.stringify({ completed: true }) });
            if (item.kind === 'todo') await removeSystemCalendarTask(item.id);
          } else {
            await api(`/me/organization-content/${item.id}/completion`, token, {
              method: 'PUT',
              body: JSON.stringify({ completed: true }),
            });
          }
          acknowledged.push(item.key);
          changed = true;
        } catch (error) {
          // 404 说明事项已经被删除，继续保留队列只会永远重试。
          if (error instanceof ApiError && error.status === 404) {
            if (item.source === 'personal' && item.kind === 'todo') await removeSystemCalendarTask(item.id);
            acknowledged.push(item.key);
          }
        }
      }
      if (changed) await reload(token);
      // 先把最新快照拉回来，再确认本地队列。否则 reload 失败时队列已清空，
      // 旧快照会让刚勾掉的待办在悬浮条上重新出现。
      if (acknowledged.length) await ackTaskBarCompletions(acknowledged);
    })();
    flushPromiseRef.current = task;
    void task.finally(() => {
      if (flushPromiseRef.current === task) flushPromiseRef.current = null;
    }).catch(() => undefined);
    return task;
  }, [reload, token]);

  /** 退出账号、会话失效或用户关闭任务条时唯一的清理入口。 */
  const shutdown = useCallback(async () => {
    stoppedByUserRef.current = true;
    if (userId != null) {
      await AsyncStorage.setItem(appEnabledKey(userId), '0').catch(() => undefined);
    }
    // 先尽力提交用户在原生界面上的勾选，再停止服务并清空账号相关的本地队列。
    await settleWithin(flushCompletions().catch(() => undefined), SHUTDOWN_FLUSH_TIMEOUT_MS);
    if (taskBarNativeAvailable) {
      await stopTaskBarOverlay().catch(() => undefined);
      await clearTaskBar().catch(() => undefined);
    }
    setEnabled(false);
    setRunning(false);
  }, [flushCompletions, setEnabled, userId]);

  // 读取开关；开关按账号隔离，换账号不会继承上一个人的任务条状态。
  useEffect(() => {
    let active = true;
    setReady(false);
    if (userId == null || Platform.OS !== 'android') {
      stoppedByUserRef.current = false;
      setEnabled(false);
      setReady(true);
      return () => { active = false; };
    }
    void (async () => {
      try {
        const [value, stopped] = await Promise.all([
          AsyncStorage.getItem(appEnabledKey(userId)),
          consumeTaskBarUserStopped(),
        ]);
        if (!active) return;
        stoppedByUserRef.current = stopped;
        const nextEnabled = value === '1' && !stopped;
        setEnabled(nextEnabled);
        if (value === '1' && stopped) await AsyncStorage.setItem(appEnabledKey(userId), '0');
        setReady(true);
      } catch {
        if (active) {
          setEnabled(false);
          setReady(true);
        }
      }
    })();
    return () => { active = false; };
  }, [setEnabled, userId]);

  // 数据变化 -> 只更新快照；服务是否启动由权限和开关决定。
  useEffect(() => {
    if (!ready) return;
    void sync().catch(() => undefined);
  }, [ready, sync]);

  // App 回前台：权限可能刚在系统设置里改变；同时补同步用户在悬浮窗上完成的待办。
  useEffect(() => {
    if (!ready || !token || userId == null) return;
    const handleActive = () => {
      void (async () => {
        // 悬浮条上滑或通知卡片被删除时，原生侧只停止服务；回到 App 后必须把开关同步为关闭。
        const stopped = await consumeTaskBarUserStopped().catch(() => false);
        if (stopped) {
          await shutdown();
          return;
        }
        await refreshPermissions().catch(() => undefined);
        await flushCompletions().catch(() => undefined);
        await sync().catch(() => undefined);
      })();
    };
    handleActive();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') handleActive();
    });
    return () => subscription.remove();
  }, [flushCompletions, ready, refreshPermissions, shutdown, sync, token, userId]);

  // 退出登录 / 关闭开关：先停服务，再清本地快照。顺序不能反，否则通知会在关闭前一瞬间闪回 0 项。
  useEffect(() => {
    if (!ready) return;
    if (enabled) return;
    void (async () => {
      if (taskBarNativeAvailable) {
        await stopTaskBarOverlay().catch(() => undefined);
        await clearTaskBar().catch(() => undefined);
      }
      setRunning(false);
    })();
  }, [enabled, ready]);

  const setTaskBarEnabled = useCallback(async (next: boolean) => {
    if (!taskBarNativeAvailable || userId == null) return false;
    setBusy(true);
    stoppedByUserRef.current = false;
    try {
      if (!next) {
        await shutdown();
        return true;
      }
      await requestNotificationPermission();
      const overlay = await canDrawTaskBarOverlay();
      if (!overlay) await requestOverlayPermission();
      setEnabled(true);
      await AsyncStorage.setItem(appEnabledKey(userId), '1');
      await updateTaskBar(payload);
      if (await canDrawTaskBarOverlay()) {
        const started = await startTaskBarOverlay();
        setRunning(started);
      }
      await refreshPermissions();
      return true;
    } catch (error) {
      if (next) {
        setEnabled(false);
        await AsyncStorage.setItem(appEnabledKey(userId), '0').catch(() => undefined);
        setRunning(false);
      }
      Alert.alert('任务条设置失败', error instanceof Error ? error.message : '请稍后重试。');
      return false;
    } finally {
      setBusy(false);
    }
  }, [payload, refreshPermissions, requestNotificationPermission, requestOverlayPermission, setEnabled, shutdown, userId]);

  return {
    available: taskBarNativeAvailable,
    ready,
    enabled,
    busy,
    running,
    overlayPermission,
    usageAccess,
    notificationsAllowed,
    itemCount: payload.items.length,
    setEnabled: setTaskBarEnabled,
    shutdown,
    requestOverlayPermission,
    requestUsagePermission,
    requestNotificationPermission,
    refreshPermissions,
  };
}
