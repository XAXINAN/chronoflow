/**
 * 页面层级模型（统一的进入 / 退出顺序）
 *
 * 一层 · 底部标签：日历首页 / 待办 / 我的
 * 二层 · 标签子页面：只能从本标签主页进入；子页面之间只能逐级返回
 * 三层以上 · 流程页面（如 个人信息清单 → 隐私政策 → 返回清单）：整条流程连续进出
 *
 * 规则：
 * 1. 子页面必须声明所属标签；标题由层级决定，页面自身不再拼标题。
 * 2. 子页面只在本标签内前进一级，不允许子页面之间横向跳转；越级进入会被忽略。
 * 3. 返回顺序固定：流程 / 子页面逐级回退 → 标签主页 → 日历首页。
 * 4. 页面之间不重复堆叠；切到其他标签会进入该标签主页，返回时回到切换前的页面。
 */
import type { AppRoute, AppTab, CalendarSubpage, GroupSubpage, NavigationState, ProfileSubpage, RouteInput } from '../shared/domain/routes';
export type { AppRoute, AppTab, CalendarSubpage, GroupSubpage, NavigationState, ProfileSubpage, RouteInput } from '../shared/domain/routes';

export const DEFAULT_TAB: AppTab = '日历';
export const TAB_LABELS: Record<AppTab, string> = { 日历: '日历', 待办: '待办', 群组: '群组', 我的: '我的', 统计: '统计' };
export const PROFILE_SUBPAGE_LABELS: Record<ProfileSubpage, string> = {
  公告: '公告', 会员: '会员', 账号密码: '修改密码', 设置: '设置', 帮助: '帮助', 系统日历: '系统日历同步', 桌面组件: '桌面小组件', 任务条: '悬浮窗与通知', 个人资料: '个人资料',
  昵称修改: '昵称修改', 时纪号修改: '时纪号修改', 手机号修改: '手机号修改', 邮箱绑定: '邮箱绑定', 实名认证: '实名认证',
  关于: '关于', 个人信息清单: '个人信息清单', 第三方共享清单: '第三方共享清单',
};
export const CALENDAR_SUBPAGE_LABELS: Record<CalendarSubpage, string> = { 日程编辑: '日程' };
export const GROUP_SUBPAGE_LABELS: Record<GroupSubpage, string> = {
  添加群组: '添加群组', 创建群组: '创建群组', 加入群组: '加入群组', 群详情: '群组详情', 群通知: '群组通知',
};

// 允许从哪些页面进入该子页面（只约束“向下进入”的方向，返回一律由返回栈逐级处理）。
// 每个子页面只能从唯一的上级进入。
const PROFILE_SUBPAGE_PARENT: Partial<Record<ProfileSubpage, ProfileSubpage[]>> = {
  个人资料: ['设置'],
  昵称修改: ['个人资料'], 时纪号修改: ['个人资料'], 手机号修改: ['个人资料'], 邮箱绑定: ['个人资料'], 实名认证: ['个人资料'],
  个人信息清单: ['设置'], 第三方共享清单: ['设置'], 关于: ['设置'], 账号密码: ['设置'], 帮助: ['设置'], 系统日历: ['设置'], 桌面组件: ['设置'], 任务条: ['设置'],
};
const PROFILE_ROOT_PAGES: ProfileSubpage[] = ['设置', '公告', '会员', '个人资料'];
const GROUP_SUBPAGE_PARENT: Partial<Record<GroupSubpage, GroupSubpage[]>> = {
  创建群组: ['添加群组'], 加入群组: ['添加群组'],
};
const GROUP_ROOT_PAGES: GroupSubpage[] = ['添加群组', '群详情', '群通知'];

export const initialRoute: AppRoute = { tab: DEFAULT_TAB, profileSubpage: null, calendarSubpage: null, groupSubpage: null };
export const initialNavigation: NavigationState = { current: initialRoute, history: [], direction: 'forward' };

export type PageIdentity = AppRoute & { editor: boolean };

const PRIMARY_TAB_POSITIONS: Partial<Record<AppTab, number>> = { '日历': 0, '待办': 1, '群组': 2, '我的': 3 };

/** 底部三个主标签按左右位置决定方向：向右切换从右切入，向左切换反向切出。 */
export function tabSwitchDirection(from: AppTab, to: AppTab): NavigationState['direction'] {
  const fromIndex = PRIMARY_TAB_POSITIONS[from];
  const toIndex = PRIMARY_TAB_POSITIONS[to];
  return fromIndex !== undefined && toIndex !== undefined && toIndex < fromIndex ? 'back' : 'forward';
}

/** 页面身份的方向推导：导航状态负责标签/子页，日程编辑由独立状态控制，需要单独判定进退。 */
export function pageTransitionDirection(previous: PageIdentity, next: PageIdentity, navigationDirection: NavigationState['direction'], currentDirection: NavigationState['direction'] = navigationDirection): NavigationState['direction'] {
  const samePage = previous.tab === next.tab && previous.profileSubpage === next.profileSubpage
    && previous.calendarSubpage === next.calendarSubpage && previous.groupSubpage === next.groupSubpage
    && previous.editor === next.editor;
  // 同一次转场持续渲染时保持已确定的方向，不能被尚未更新的导航方向翻转。
  if (samePage) return currentDirection;
  const navigated = previous.tab !== next.tab || previous.profileSubpage !== next.profileSubpage
    || previous.calendarSubpage !== next.calendarSubpage || previous.groupSubpage !== next.groupSubpage;
  if (navigated) return navigationDirection;
  if (!previous.editor && next.editor) return 'forward';
  if (previous.editor && !next.editor) return 'back';
  return navigationDirection;
}
export function isSubpage(route: AppRoute) { return route.profileSubpage !== null || route.calendarSubpage !== null || route.groupSubpage !== null; }
export function routesEqual(a: AppRoute, b: AppRoute) { return a.tab === b.tab && a.profileSubpage === b.profileSubpage && a.calendarSubpage === b.calendarSubpage && a.groupSubpage === b.groupSubpage; }
export function homeRoute(tab: AppTab): AppRoute { return { tab, profileSubpage: null, calendarSubpage: null, groupSubpage: null }; }

/** 页面标题由层级决定：二级页显示页面名，一级页显示标签名。 */
export function routeTitle(route: AppRoute) {
  if (route.tab === '我的' && route.profileSubpage) return PROFILE_SUBPAGE_LABELS[route.profileSubpage];
  if (route.tab === '日历' && route.calendarSubpage) return CALENDAR_SUBPAGE_LABELS[route.calendarSubpage];
  if (route.tab === '群组' && route.groupSubpage) return GROUP_SUBPAGE_LABELS[route.groupSubpage];
  return TAB_LABELS[route.tab];
}

/** 归一化：子页面只在所属标签内有效。 */
export function resolveRoute(input: RouteInput): AppRoute {
  return {
    tab: input.tab,
    profileSubpage: input.tab === '我的' ? input.profileSubpage ?? null : null,
    calendarSubpage: input.tab === '日历' ? input.calendarSubpage ?? null : null,
    groupSubpage: input.tab === '群组' ? input.groupSubpage ?? null : null,
  };
}

/**
 * 只允许：在本标签内前进一级、返回上一级、切到其他标签主页。
 * 拒绝：子页面之间横向跳级、越级进入子页面（例如直接进入「手机号修改」），
 *       以及从子页面跳到别的标签的子页面。被拒绝时导航保持不动。
 */
export function canNavigate(from: AppRoute, input: RouteInput): boolean {
  const to = resolveRoute(input);
  if (from.tab !== to.tab) return !isSubpage(to);
  if (to.profileSubpage !== from.profileSubpage) {
    if (!to.profileSubpage) return true;
    // 标签主页只能进入根入口页；子页面只能进入其直属下一级页面。
    return from.profileSubpage === null
      ? PROFILE_ROOT_PAGES.includes(to.profileSubpage)
      : (PROFILE_SUBPAGE_PARENT[to.profileSubpage] || []).includes(from.profileSubpage);
  }
  // 日历的「日程编辑」只能从日历主页进入，层级与「我的」入口页一致。
  if (to.calendarSubpage !== from.calendarSubpage) return !to.calendarSubpage || from.calendarSubpage === null || from.tab !== '日历' && from.calendarSubpage === null;
  if (to.groupSubpage !== from.groupSubpage) {
    if (!to.groupSubpage) return true;
    return from.groupSubpage === null
      ? GROUP_ROOT_PAGES.includes(to.groupSubpage)
      : (GROUP_SUBPAGE_PARENT[to.groupSubpage] || []).includes(from.groupSubpage);
  }
  return true;
}

export function navigate(state: NavigationState, input: RouteInput): NavigationState {
  const to = resolveRoute(input);
  if (routesEqual(to, state.current)) return state;
  // 回到本标签主页等同于逐级返回，不新增历史（即使当前就在主页，也保持不堆叠）。
  if (state.current.tab === to.tab && !isSubpage(to)) return back(state);
  if (!canNavigate(state.current, to)) return state;
  // 切到其他标签主页：压入当前页面，返回时回到切换前的页面。
  if (state.current.tab !== to.tab) return { current: to, history: [...state.history, state.current], direction: tabSwitchDirection(state.current.tab, to.tab) };
  // 本标签内前进一级：子页面之间的跳级已由 canNavigate 拦截。
  return { current: to, history: [...state.history, state.current], direction: 'forward' };
}

export function navigateTab(state: NavigationState, tab: AppTab): NavigationState {
  if (state.current.tab === tab && !isSubpage(state.current)) return state;
  return navigate(state, { tab });
}

/**
 * 外部入口（任务条、通知）直达目标页：清空旧历史，不沿用上次停留的页面。
 */
export function deepLinkNavigation(input: RouteInput): NavigationState {
  const current = resolveRoute(input);
  const history: AppRoute[] = [];
  return { current, history, direction: 'forward' };
}

/** 逐级返回：先流程 / 子页面，再标签主页，最后日历首页。 */
export function back(state: NavigationState): NavigationState {
  if (state.history.length) return { current: state.history[state.history.length - 1], history: state.history.slice(0, -1), direction: 'back' };
  if (state.current.tab === '群组' && state.current.groupSubpage) {
    return { current: homeRoute('群组'), history: [], direction: 'back' };
  }
  if (!routesEqual(state.current, initialRoute)) return { current: initialRoute, history: [], direction: 'back' };
  return state;
}

export function canGoBack(state: NavigationState) { return back(state) !== state; }
