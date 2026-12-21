import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAppDialog } from '../shared/components/AppDialog';
import { api, apiPage } from '../shared/services/api';
import { DEFAULT_PAGE_LIMIT, MAX_PAGE_FETCHES, collectPages } from '../shared/domain/pagination';
import type { CollectedPages } from '../shared/domain/pagination';
import type { AccountProfile, EventItem, TodoItem } from '../shared/models/api';

/**
 * 回到前台时，数据在这个时长内视为新鲜，不重复全量拉取。
 */
const FOREGROUND_REFRESH_INTERVAL_MS = 60_000;

/**
 * 只负责日程、待办和账号资料的加载状态。提醒、桌面组件和系统日历同步
 * 由各自 feature 的同步 hook 订阅这些数据后独立处理。
 */
export function useUserData(token: string | null) {
  const Alert = useAppDialog();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [fetching, setFetching] = useState(false);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const generation = useRef(0);
  const lastLoadedAt = useRef(0);
  const loading = useRef(false);
  const truncatedShown = useRef(false);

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

  const load = useCallback(async (requestToken: string) => {
    const requestGeneration = ++generation.current;
    const isCurrent = () => requestGeneration === generation.current;
    loading.current = true;
    setFetching(true);
    try {
      // 日程与待办都可能是多页（服务端每页最多 500 条），必须显式翻页后再合并。
      const [eventsResult, todosResult, profile] = await Promise.all([
        loadCollection<EventItem>(requestToken, '/events', isCurrent),
        loadCollection<TodoItem>(requestToken, '/todos', isCurrent),
        api<AccountProfile>('/auth/me', requestToken),
      ]);

      if (!isCurrent()) return;
      if (eventsResult.status === 'cancelled' || todosResult.status === 'cancelled') return;
      setEvents(eventsResult.items);
      setTodos(todosResult.items);
      setAccount(profile);
      lastLoadedAt.current = Date.now();

      const truncated = eventsResult.status === 'truncated' || todosResult.status === 'truncated';
      if (truncated && !truncatedShown.current) {
        truncatedShown.current = true;
        Alert.alert(
          '数据量较大，只加载了部分内容',
          `日程或待办超过单次可加载上限（最多 ${MAX_PAGE_FETCHES * DEFAULT_PAGE_LIMIT} 条），日历与提醒可能不完整。请删除不再需要的日程或清理已完成待办后重试。`,
        );
      }
    } finally {
      if (isCurrent()) {
        loading.current = false;
        setFetching(false);
      }
    }
  }, [Alert, loadCollection]);

  const clear = useCallback(() => {
    generation.current += 1;
    setEvents([]);
    setTodos([]);
    setAccount(null);
    truncatedShown.current = false;
    lastLoadedAt.current = 0;
    loading.current = false;
    setFetching(false);
  }, []);

  useEffect(() => {
    if (!account) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' || !token) return;
      if (loading.current || Date.now() - lastLoadedAt.current < FOREGROUND_REFRESH_INTERVAL_MS) return;
      void load(token).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [account, token, load]);

  return { events, todos, account, setAccount, load, clear, fetching };
}
