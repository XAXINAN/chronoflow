import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, api } from '../../shared/services/api';
import {
  ORGANIZATION_CONTENT_PAGE_SIZE,
  calendarOrganizations,
  hiddenOrganizationsKey,
  loadOrganizationContent,
  organizationCalendarEvents,
  organizationTodos,
} from './organizationCalendar';
import type { DepartmentIdentity, OrganizationContent, OrganizationTodo } from './organizationCalendar';

export function useOrganizationCalendar(token: string | null, userId: number | undefined) {
  const [items, setItems] = useState<OrganizationContent[]>([]);
  const [identities, setIdentities] = useState<DepartmentIdentity[]>([]);
  const [hidden, setHidden] = useState<number[]>([]);
  const [loadedUser, setLoadedUser] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [todoBusy, setTodoBusy] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const sessionScope = useRef({ token, userId, version: 0, blocked: false });
  const pendingWrites = useRef(new Set<Promise<void>>());
  if (sessionScope.current.token !== token || sessionScope.current.userId !== userId) {
    sessionScope.current = { token, userId, version: sessionScope.current.version + 1, blocked: false };
  }
  const key = userId == null ? null : hiddenOrganizationsKey(userId);

  const refresh = useCallback(async () => {
    if (!token || userId == null) return;
    // 新刷新立即取消上一次请求：旧请求不再继续翻页，也不会回写状态。
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    const current = ++generation.current;
    const isCurrent = () => current === generation.current && !controller.signal.aborted;
    setFetching(true);
    try {
      const accounts = await api<DepartmentIdentity[]>('/me/department-accounts', token, { signal: controller.signal });
      if (!isCurrent()) return;
      const loaded = await loadOrganizationContent(
        (before, signal) => api<OrganizationContent[]>(
          `/me/organization-content?limit=${ORGANIZATION_CONTENT_PAGE_SIZE}${before == null ? '' : `&before=${before}`}`,
          token,
          { signal },
        ),
        { signal: controller.signal, isCurrent },
      );
      if (loaded.status === 'cancelled' || !isCurrent()) return;
      setItems(loaded.items);
      setIdentities(accounts);
      setTruncated(loaded.truncated);
      setError(false);
    } catch (requestError) {
      // 取消不是错误：调用方已经切换到新的会话 / 新的刷新。
      if (!isCurrent()) return;
      if (requestError instanceof ApiError && requestError.isUnauthorized) return;
      setError(true);
    } finally {
      if (isCurrent()) {
        setFetching(false);
        inFlight.current = null;
      }
    }
  }, [token, userId]);

  useEffect(() => {
    generation.current++;
    inFlight.current?.abort();
    inFlight.current = null;
    setItems([]); setIdentities([]); setHidden([]); setLoadedUser(null);
    setError(false); setTruncated(false); setTodoBusy(false); setFetching(true);
    if (!key || userId == null) return;
    let active = true;
    AsyncStorage.getItem(key).then(value => {
      if (!active) return;
      try { const parsed: unknown = JSON.parse(value || '[]'); setHidden(Array.isArray(parsed) ? parsed.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : []); } catch { setHidden([]); }
      setLoadedUser(userId);
    }).catch(() => { if (active) { setHidden([]); setLoadedUser(userId); } });
    void refresh();
    return () => {
      active = false;
      generation.current++;
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [key, userId, refresh]);

  useEffect(() => {
    if (!token || userId == null) return;
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => subscription.remove();
  }, [token, userId, refresh]);

  const toggle = useCallback(async (organizationId: number) => {
    if (!key || !token || loadedUser !== userId || sessionScope.current.blocked ||
        sessionScope.current.token !== token || sessionScope.current.userId !== userId) return;
    const version = sessionScope.current.version;
    const next = hidden.includes(organizationId) ? hidden.filter(id => id !== organizationId) : [...hidden, organizationId];
    const write = AsyncStorage.setItem(key, JSON.stringify(next));
    pendingWrites.current.add(write);
    try {
      await write;
      if (version === sessionScope.current.version && !sessionScope.current.blocked) setHidden(next);
    } finally { pendingWrites.current.delete(write); }
  }, [key, token, loadedUser, userId, hidden]);

  /**
   * 完成 / 取消完成组织待办。
   * 只调用组织内容完成接口（个人待办接口不参与），成功后只更新对应条目。
   * 权限失效（403/404）时刷新列表，让界面与服务端重新对齐。
   */
  const completeTodo = useCallback(async (todo: OrganizationTodo, completed: boolean) => {
    if (!token || userId == null) throw new Error('登录状态已失效，请重新登录后重试。');
    const version = sessionScope.current.version;
    if (todoBusy) return;
    setTodoBusy(true);
    try {
      await api(`/me/organization-content/${todo.id}/completion`, token, { method: 'PUT', body: JSON.stringify({ completed }) });
      if (version !== sessionScope.current.version || sessionScope.current.token !== token) return;
      setItems(current => current.map(item => item.id === todo.id && item.kind === 'todo' ? { ...item, completed } : item));
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) void refresh();
      throw error;
    } finally {
      setTodoBusy(false);
    }
  }, [token, userId, todoBusy, refresh]);

  const stopPreferenceWrites = useCallback(async () => {
    sessionScope.current.blocked = true;
    await Promise.allSettled([...pendingWrites.current]);
  }, []);

  const organizations = useMemo(() => calendarOrganizations(items, identities), [items, identities]);
  const events = useMemo(() => loadedUser === userId && userId != null ? organizationCalendarEvents(items, new Set(hidden)) : [], [items, hidden, loadedUser, userId]);
  const todos = useMemo(() => organizationTodos(items), [items]);
  return {
    organizations, hidden, items, events, todos, truncated, refresh, toggle, completeTodo, todoBusy,
    stopPreferenceWrites, error, ready: !fetching && loadedUser === userId && userId != null,
  };
}
