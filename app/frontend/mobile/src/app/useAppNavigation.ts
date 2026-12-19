import { useCallback, useState } from 'react';
import { back, canGoBack, canNavigate, deepLinkNavigation, initialNavigation, navigate, navigateTab, routeTitle } from './navigation';
import type { AppTab, NavigationState, ProfileSubpage, RouteInput } from './navigation';
export type { ProfileSubpage, OrganizationSubpage } from './navigation';

/**
 * 统一的进入 / 退出入口：所有跳转都经过这里，越级或跨标签子页面跳转会被忽略。
 * 页面只拿 goBack / navigateToRoute / navigateTab，不直接改导航状态。
 */
export function useAppNavigation(onLeaveTodos: () => void) {
  const [state, setState] = useState<NavigationState>(initialNavigation);
  // 离开「待办」时收起输入框等临时界面，避免切走后残留。
  const leave = useCallback((from: NavigationState) => {
    if (from.current.tab === '待办') onLeaveTodos();
  }, [onLeaveTodos]);
  function navigateToRoute(route: RouteInput) {
    setState(current => {
      if (!canNavigate(current.current, route)) return current;
      leave(current);
      return navigate(current, route);
    });
  }
  function navigateTabTo(tab: AppTab) {
    setState(current => {
      if (current.current.tab === tab && current.current.profileSubpage === null && current.current.organizationSubpage === null) return current;
      leave(current);
      return navigateTab(current, tab);
    });
  }
  /** 外部深链入口：直接替换到目标页面，避免残留上一次停留的标签或子页面。 */
  function openDeepLink(route: RouteInput) {
    setState(current => {
      leave(current);
      return deepLinkNavigation(route);
    });
  }
  function goBack() {
    setState(current => {
      if (!canGoBack(current)) return current;
      leave(current);
      return back(current);
    });
  }
  function resetNavigation() { setState(initialNavigation); }
  const showBack = state.current.tab !== '日历' || state.current.profileSubpage !== null || state.current.organizationSubpage !== null || state.current.calendarSubpage !== null;
  return {
    tab: state.current.tab,
    profileSubpage: state.current.profileSubpage as ProfileSubpage | null,
    organizationSubpage: state.current.organizationSubpage,
    calendarSubpage: state.current.calendarSubpage,
    chatSubpage: state.current.chatSubpage ?? null,
    routeHistory: state.history,
    navigationDirection: state.direction,
    title: routeTitle(state.current),
    showBack,
    canGoBack: canGoBack(state),
    navigateToRoute, navigateTab: navigateTabTo, openDeepLink, goBack, resetNavigation,
  };
}
