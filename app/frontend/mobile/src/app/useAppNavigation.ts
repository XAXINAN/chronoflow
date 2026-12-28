import { useCallback, useRef, useState } from 'react';
import { back, canGoBack, canNavigate, deepLinkNavigation, initialNavigation, navigate, navigateTab, routeTitle } from './navigation';
import type { AppTab, GroupSubpage, NavigationState, ProfileSubpage, RouteInput } from './navigation';
export type { GroupSubpage, ProfileSubpage } from './navigation';

/**
 * 统一的进入 / 退出入口：所有跳转都经过这里，越级或跨标签子页面跳转会被忽略。
 * 页面只拿 goBack / navigateToRoute / navigateTab，不直接改导航状态。
 */
export function useAppNavigation(onLeaveTodos: () => void) {
  const [state, setState] = useState<NavigationState>(initialNavigation);
  const stateRef = useRef(state);
  stateRef.current = state;
  const onLeaveTodosRef = useRef(onLeaveTodos);
  onLeaveTodosRef.current = onLeaveTodos;

  /**
   * 离开「待办」时收起输入框等临时界面，避免切走后残留。
   * 必须放在 state updater 之外同步执行：否则同一事件里先 openDeepLink
   * 再 openTodoEditor 时，延迟执行的 onLeaveTodos 会把刚打开的编辑页关掉。
   */
  const commit = useCallback((next: NavigationState) => {
    const previous = stateRef.current;
    if (next === previous) return;
    stateRef.current = next;
    if (previous.current.tab === '待办' && next.current.tab !== '待办') onLeaveTodosRef.current();
    setState(next);
  }, []);
  function navigateToRoute(route: RouteInput) {
    const current = stateRef.current;
    if (!canNavigate(current.current, route)) return;
    commit(navigate(current, route));
  }
  function navigateTabTo(tab: AppTab) {
    commit(navigateTab(stateRef.current, tab));
  }
  /** 外部深链入口：直接替换到目标页面，避免残留上一次停留的标签或子页面。 */
  function openDeepLink(route: RouteInput) {
    commit(deepLinkNavigation(route));
  }
  function goBack() {
    const current = stateRef.current;
    if (!canGoBack(current)) return;
    commit(back(current));
  }
  function resetNavigation() {
    if (stateRef.current.current.tab === '待办') onLeaveTodosRef.current();
    stateRef.current = initialNavigation;
    setState(initialNavigation);
  }
  const showBack = state.current.tab !== '日历' || state.current.profileSubpage !== null
    || state.current.calendarSubpage !== null || state.current.groupSubpage !== null;
  return {
    tab: state.current.tab,
    profileSubpage: state.current.profileSubpage as ProfileSubpage | null,
    calendarSubpage: state.current.calendarSubpage,
    groupSubpage: state.current.groupSubpage as GroupSubpage | null,
    routeHistory: state.history,
    navigationDirection: state.direction,
    title: routeTitle(state.current),
    showBack,
    canGoBack: canGoBack(state),
    navigateToRoute, navigateTab: navigateTabTo, openDeepLink, goBack, resetNavigation,
  };
}
