import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { parseDeepLink } from './deepLink';
import type { DeepLinkTarget } from './deepLink';
import { dateFromKey, dateKey } from '../shared/domain/schedule';
import type { EventItem, TodoItem } from '../shared/models/api';
import type { RouteInput } from '../shared/domain/routes';

type DeepLinkNavigationDeps = {
  token: string | null;
  accountId: number | null | undefined;
  events: EventItem[];
  todos: TodoItem[];
  openDeepLink: (route: RouteInput) => void;
  openEditor: (item?: EventItem) => void;
  openTodoEditor: (todo: TodoItem) => void;
  setSelected: (date: Date) => void;
  setMonth: (date: Date) => void;
  setEditor: (value: boolean) => void;
  setTodoComposerOpen: (value: boolean) => void;
  setTodoBulkSelecting: (value: boolean) => void;
  setSelectedTodoIds: (value: Set<number>) => void;
  setBulkSelecting: (value: boolean) => void;
  setSelectedEventIds: (value: Set<number>) => void;
};

/**
 * 任务条 / 通知打开 App 的深链解析与分发。AppContent 只注入各 controller 的
 * 入口（导航、编辑器、日期与选择状态），不在这里写「去哪一页、打开哪个编辑器」。
 */
export function useDeepLinkNavigation(deps: DeepLinkNavigationDeps): void {
  const {
    token, accountId, events, todos, openDeepLink, openEditor, openTodoEditor,
    setSelected, setMonth, setEditor, setTodoComposerOpen, setTodoBulkSelecting,
    setSelectedTodoIds, setBulkSelecting, setSelectedEventIds,
  } = deps;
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
    if (!pendingDeepLink || !token || accountId == null) return;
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
  }, [pendingDeepLink, token, accountId, events, todos, openDeepLink, openEditor, openTodoEditor]);
}
