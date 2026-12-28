import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { createSingleUseInitialUrlReader, parseDeepLink } from './deepLink';
import type { DeepLinkTarget } from './deepLink';
import { dateFromKey, dateKey } from '../shared/domain/schedule';
import type { EventItem, GroupEventItem, GroupTodoItem, TodoItem } from '../shared/models/api';
import type { RouteInput } from '../shared/domain/routes';
import type { GroupFocusTarget } from '../features/groups/useGroupsController';

type DeepLinkNavigationDeps = {
  token: string | null;
  accountId: number | null | undefined;
  userDataFetching: boolean;
  events: EventItem[];
  todos: TodoItem[];
  groupEvents: GroupEventItem[];
  groupTodos: GroupTodoItem[];
  openDeepLink: (route: RouteInput) => void;
  openGroupItem: (groupId: number, target: GroupFocusTarget) => void;
  openGroupJoin: (code: string) => void;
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
  setSourcePageOpen: (value: boolean) => void;
};

const readInitialUrlOnce = createSingleUseInitialUrlReader(() => Linking.getInitialURL().then(url => url ?? null));

/**
 * 任务条 / 通知打开 App 的深链解析与分发。AppContent 只注入各 controller 的
 * 入口（导航、编辑器、日期与选择状态），不在这里写「去哪一页、打开哪个编辑器」。
 */
export function useDeepLinkNavigation(deps: DeepLinkNavigationDeps): void {
  const {
    token, accountId, userDataFetching, events, todos, groupEvents, groupTodos, openDeepLink, openGroupItem, openGroupJoin, openEditor, openTodoEditor,
    setSelected, setMonth, setEditor, setTodoComposerOpen, setTodoBulkSelecting,
    setSelectedTodoIds, setBulkSelecting, setSelectedEventIds, setSourcePageOpen,
  } = deps;
  const [pendingDeepLink, setPendingDeepLink] = useState<DeepLinkTarget | null>(null);

  useEffect(() => {
    let active = true;
    const handleUrl = (url: string | null | undefined) => {
      if (!active) return;
      const target = parseDeepLink(url);
      if (target) setPendingDeepLink(target);
    };
    void readInitialUrlOnce().then(handleUrl).catch(() => undefined);
    const subscription = Linking.addEventListener('url', event => handleUrl(event.url));
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!pendingDeepLink || !token || accountId == null) return;
    const target = pendingDeepLink;
    const focus = target.focus;

    if (focus?.source === 'group' && userDataFetching) return;

    const applyDate = (value: string | Date | null) => {
      const date = value instanceof Date ? value : value ? dateFromKey(value) : null;
      if (!date || !Number.isFinite(date.getTime())) return;
      if (typeof value === 'string' && dateKey(date) !== value) return;
      setSelected(date);
      setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    };
    const resetTransientState = () => {
      applyDate(target.date);
      setEditor(false);
      setTodoComposerOpen(false);
      setTodoBulkSelecting(false);
      setSelectedTodoIds(new Set());
      setBulkSelecting(false);
      setSelectedEventIds(new Set());
      setSourcePageOpen(false);
    };

    if (target.groupInviteCode) {
      setPendingDeepLink(null);
      resetTransientState();
      openGroupJoin(target.groupInviteCode);
      return;
    }

    if (focus?.source === 'group') {
      if (focus.kind === 'event') {
        const groupEvent = groupEvents.find(item => item.id === focus.id && item.occurrence_date === focus.occurrenceDate);
        if (groupEvent) {
          setPendingDeepLink(null);
          resetTransientState();
          openGroupItem(groupEvent.group_id, {
            groupId: groupEvent.group_id,
            kind: 'event',
            eventId: groupEvent.id,
            occurrenceDate: groupEvent.occurrence_date,
          });
          return;
        }
      } else {
        const groupTodo = groupTodos.find(item => item.id === focus.id);
        if (groupTodo) {
          setPendingDeepLink(null);
          resetTransientState();
          openGroupItem(groupTodo.group_id, {
            groupId: groupTodo.group_id,
            kind: 'todo',
            todoId: groupTodo.id,
          });
          return;
        }
      }
      setPendingDeepLink(null);
      resetTransientState();
      openDeepLink(target.route);
      return;
    }

    setPendingDeepLink(null);
    resetTransientState();

    if (focus?.kind === 'event') {
      if (focus.source === 'personal') {
        const event = events.find(item => item.id === focus.id);
        if (event) {
          const anchor = event.start_at ?? event.end_at;
          if (anchor) applyDate(new Date(anchor));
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
  }, [pendingDeepLink, token, accountId, userDataFetching, events, todos, groupEvents, groupTodos, openDeepLink, openGroupItem, openGroupJoin, openEditor, openTodoEditor, setSourcePageOpen]);
}
