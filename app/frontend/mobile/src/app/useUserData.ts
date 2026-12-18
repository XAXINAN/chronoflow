import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAppDialog } from '../shared/components/AppDialog';
import { api, apiPage } from '../shared/services/api';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_FETCHES, collectPages } from '../shared/domain/pagination';
import type { CollectedPages } from '../shared/domain/pagination';
import type { AccountProfile, EventItem, TodoItem } from '../shared/models/api';
import { syncReminders } from '../features/calendar/syncReminders';
import { clearSystemCalendarEvents } from '../features/calendar/systemCalendar';
import { clearWidgetData, publishWidgetData } from '../features/widget/publishWidget';
import { buildWidgetData } from '../features/widget/widgetData';

/**
 * 回到前台时，数据在这个时长内视为新鲜：只补提醒，不重复全量拉取。
 * 超过该时长才做一次完整的分页刷新（避免每次切前台都拉全部日程/待办）。
 */
const FOREGROUND_REFRESH_INTERVAL_MS = 60_000;
/** 短暂切出再切回（如下拉通知栏、系统授权页）不触发全量刷新；停留更久则同步一次。 */
const SHORT_BACKGROUND_MS = 8_000;

export function useUserData(token: string | null) {
  const Alert = useAppDialog();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const generation = useRef(0);
  // 最近一次的事件快照：回到前台 / 点击提醒时用它补排，即使这次网络刷新失败也能补。
  const latestEvents = useRef<EventItem[]>([]);
  const reminderLimitShown = useRef(false);
  // 数据完整加载的时间点，用于前台切换时的条件刷新。
  const lastLoadedAt = useRef(0);
  const backgroundedAt = useRef(0);
  const loading = useRef(false);
  const truncatedShown = useRef(false);

  useEffect(() => { latestEvents.current = events; }, [events]);

  /**
   * 提醒对账（top-up）。窗口内补齐、窗口外等待下一次触发。
   * 排程被截断（窗口内条目超过系统上限）时说明产品约束，每个会话只提示一次。
   */
  const applyReminders = useCallback(async (list: EventItem[]) => {
    const result = await syncReminders(list);
    if (result.truncated && !reminderLimitShown.current) {
      reminderLimitShown.current = true;
      Alert.alert(
        '提醒排定数量有限',
        '为保证系统通知可靠，最多预排未来 30 天内的 60 条提醒。超出部分会在你下次打开应用、回到前台或点击任一提醒时自动补充；长时间不打开应用时，较远的提醒可能收不到。',
      );
    }
  }, [Alert]);

  /** 逐页拉取一个集合，直到 X-Has-More 为 false（有客户端硬上限）。 */
  const loadCollection = useCallback(async <T extends { id: number }>(
    requestToken: string,
    path: string,
    isCurrent: () => boolean,
  ): Promise<CollectedPages<T>> => {
    return collectPages<T>(async offset => {
      const { data, page } = await apiPage<T[]>(
        `${path}?limit=${DEFAULT_PAGE_LIMIT}&offset=${offset}`,
        requestToken,
        {},
        { offset, limit: DEFAULT_PAGE_LIMIT },
      );
      return { items: data, hasMore: page.hasMore, offset };
    }, { maxPages: MAX_PAGE_FETCHES, isCurrent });
  }, []);

  const load = useCallback(async (token: string) => {
    const requestGeneration = ++generation.current;
    const isCurrent = () => requestGeneration === generation.current;
    loading.current = true;
    try {
      // 日程与待办都可能是多页（服务端每页最多 500 条），必须显式翻页后再合并，
      // 否则日历和提醒会静默缺少数据。三条请求并行，翻页各自进行。
      const [eventsResult, todosResult, profile] = await Promise.all([
        loadCollection<EventItem>(token, '/events', isCurrent),
        loadCollection<TodoItem>(token, '/todos', isCurrent),
        api<AccountProfile>('/auth/me', token),
      ]);

      if (!isCurrent()) return;
      if (eventsResult.status === 'cancelled' || todosResult.status === 'cancelled') return;
      setEvents(eventsResult.items);
      setTodos(todosResult.items);
      setAccount(profile);
      lastLoadedAt.current = Date.now();
      // 桌面组件只展示标题和待办，不写入令牌；失败不应影响主流程。
      void publishWidgetData(buildWidgetData(
        eventsResult.items, todosResult.items, new Date(), profile.id,
      )).catch(() => {});

      const truncated = eventsResult.status === 'truncated' || todosResult.status === 'truncated';
      if (truncated && !truncatedShown.current) {
        truncatedShown.current = true;
        Alert.alert(
          '数据量较大，只加载了部分内容',
          `日程或待办超过单次可加载上限（最多 ${MAX_PAGE_FETCHES * DEFAULT_PAGE_LIMIT} 条），日历与提醒可能不完整。请删除不再需要的日程或清理已完成待办后重试。`,
        );
      }

      // 提醒使用合并后的完整数据集。
      void applyReminders(eventsResult.items).catch(error => Alert.alert('提醒同步失败', error instanceof Error ? error.message : '请稍后重新打开应用以重试。'));
    } finally {
      if (isCurrent()) loading.current = false;
    }
  }, [Alert, applyReminders, loadCollection]);

  const clear = useCallback(() => {
    generation.current += 1;
    setEvents([]); setTodos([]); setAccount(null);
    void clearWidgetData().catch(() => {});
    // 退出/切换账号时移除由时纪流写入系统日历的条目，避免下一位使用者看到。
    void clearSystemCalendarEvents().catch(() => {});
    latestEvents.current = [];
    reminderLimitShown.current = false;
    truncatedShown.current = false;
    lastLoadedAt.current = 0;
    loading.current = false;
    void syncReminders([]).catch(() => Alert.alert('提醒清理失败', '请检查系统通知设置后重试。'));
  }, [Alert]);

  useEffect(() => {
    if (!account) return;
    backgroundedAt.current = 0;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background' || state === 'inactive') {
        if (!backgroundedAt.current) backgroundedAt.current = Date.now();
        return;
      }
      if (state !== 'active' || !token) return;
      const awayMs = backgroundedAt.current ? Date.now() - backgroundedAt.current : Number.POSITIVE_INFINITY;
      backgroundedAt.current = 0;
      const fresh = Date.now() - lastLoadedAt.current < FOREGROUND_REFRESH_INTERVAL_MS;
      // 短暂离开且数据仍新鲜，或正在加载：只按现有数据补排提醒（离线也有效）。
      if (loading.current || (fresh && awayMs < SHORT_BACKGROUND_MS)) {
        void applyReminders(latestEvents.current).catch(() => {});
        return;
      }
      void load(token).catch(() => Alert.alert('数据刷新失败', '请检查网络后重试。'));
    });
    return () => subscription.remove();
  }, [account, token, load, applyReminders, Alert]);

  // 点击提醒回到应用也是补充排程的时机：用户可能很久没有主动打开应用。
  useEffect(() => {
    if (!token) return;
    const subscription = Notifications.addNotificationResponseReceivedListener(() => {
      void applyReminders(latestEvents.current).catch(() => {});
    });
    return () => subscription.remove();
  }, [token, applyReminders]);

  return { events, todos, account, setAccount, load, clear };
}
