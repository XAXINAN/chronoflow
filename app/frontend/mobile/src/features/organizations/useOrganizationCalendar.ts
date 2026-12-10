import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../shared/services/api';
import { calendarOrganizations, hiddenOrganizationsKey, organizationCalendarEvents } from './organizationCalendar';
import type { DepartmentIdentity, OrganizationContent } from './organizationCalendar';

export function useOrganizationCalendar(token: string | null, userId: number | undefined) {
  const [items, setItems] = useState<OrganizationContent[]>([]);
  const [identities, setIdentities] = useState<DepartmentIdentity[]>([]);
  const [hidden, setHidden] = useState<number[]>([]);
  const [loadedUser, setLoadedUser] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [fetching, setFetching] = useState(true);
  const generation = useRef(0);
  const sessionScope = useRef({ token, userId, version: 0, blocked: false });
  const pendingWrites = useRef(new Set<Promise<void>>());
  if (sessionScope.current.token !== token || sessionScope.current.userId !== userId) {
    sessionScope.current = { token, userId, version: sessionScope.current.version + 1, blocked: false };
  }
  const key = userId == null ? null : hiddenOrganizationsKey(userId);

  const refresh = useCallback(async () => {
    if (!token || userId == null) return;
    const current = ++generation.current;
    setFetching(true);
    try {
      const all: OrganizationContent[] = [];
      const accounts = await api<DepartmentIdentity[]>('/me/department-accounts', token);
      let before: number | undefined;
      for (;;) {
        const page = await api<OrganizationContent[]>(`/me/organization-content?limit=100${before == null ? '' : `&before=${before}`}`, token);
        all.push(...page);
        if (page.length < 100) break;
        const next = page[page.length - 1].id;
        if (before != null && next >= before) throw new Error('Invalid organization content pagination');
        before = next;
      }
      if (current === generation.current) { setItems(all); setIdentities(accounts); setError(false); }
    } catch {
      if (current === generation.current) setError(true);
    } finally {
      if (current === generation.current) setFetching(false);
    }
  }, [token, userId]);

  useEffect(() => {
    generation.current++;
    setItems([]); setIdentities([]); setHidden([]); setLoadedUser(null); setError(false); setFetching(true);
    if (!key || userId == null) return;
    let active = true;
    AsyncStorage.getItem(key).then(value => {
      if (!active) return;
      try { const parsed: unknown = JSON.parse(value || '[]'); setHidden(Array.isArray(parsed) ? parsed.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : []); } catch { setHidden([]); }
      setLoadedUser(userId);
    }).catch(() => { if (active) { setHidden([]); setLoadedUser(userId); } });
    void refresh();
    return () => { active = false; generation.current++; };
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

  const stopPreferenceWrites = useCallback(async () => {
    sessionScope.current.blocked = true;
    await Promise.allSettled([...pendingWrites.current]);
  }, []);

  const organizations = useMemo(() => calendarOrganizations(items, identities), [items, identities]);
  const events = useMemo(() => loadedUser === userId && userId != null ? organizationCalendarEvents(items, new Set(hidden)) : [], [items, hidden, loadedUser, userId]);
  return { organizations, hidden, events, refresh, toggle, stopPreferenceWrites, error, ready: !fetching && loadedUser === userId && userId != null };
}
