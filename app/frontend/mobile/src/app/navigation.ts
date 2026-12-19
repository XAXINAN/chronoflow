/**
 * 页面层级模型（统一的进入 / 退出顺序）
 *
 * 一层 · 底部标签：日历首页 / 待办 / 组织 / 纪灵 / 我的
 * 二层 · 标签子页面：只能从本标签主页进入；子页面之间只能逐级返回
 * 三层以上 · 流程页面（如 个人信息清单 → 隐私政策 → 返回清单）：整条流程连续进出
 *
 * 规则：
 * 1. 子页面必须声明所属标签；标题由层级决定，页面自身不再拼标题。
 * 2. 子页面只在本标签内前进一级，不允许子页面之间横向跳转；越级进入会被忽略。
 * 3. 返回顺序固定：流程 / 子页面逐级回退 → 标签主页 → 日历首页。
 * 4. 页面之间不重复堆叠；切到其他标签会进入该标签主页，返回时回到切换前的页面。
 */
export type ProfileSubpage = '会员' | '账号密码' | '设置' | '任务条' | '任务条困惑' | '个人资料' | '更换头像' | '昵称修改' | '手机号修改' | '邮箱绑定' | '实名认证' | '加入租户' | '关于' | '个人信息清单' | '第三方共享清单';
export type OrganizationSubpage = 'scope' | 'accounts' | 'claim' | 'todos';
export type ChatSubpage = '图片草稿';
export type CalendarSubpage = '日程编辑' | '图片草稿';
export type AppTab = '日历' | '待办' | '组织' | '纪灵' | '我的' | '统计';
export type AppRoute = { tab: AppTab; profileSubpage: ProfileSubpage | null; organizationSubpage: OrganizationSubpage | null; calendarSubpage: CalendarSubpage | null; chatSubpage?: ChatSubpage | null };
export type RouteInput = { tab: AppTab; profileSubpage?: ProfileSubpage | null; organizationSubpage?: OrganizationSubpage | null; calendarSubpage?: CalendarSubpage | null; chatSubpage?: ChatSubpage | null };
export type NavigationState = { current: AppRoute; history: AppRoute[]; direction: 'forward' | 'back' };

export const DEFAULT_TAB: AppTab = '日历';
export const TAB_LABELS: Record<AppTab, string> = { 日历: '日历', 待办: '待办', 组织: '组织', 纪灵: '纪灵', 我的: '我的', 统计: '统计' };
export const PROFILE_SUBPAGE_LABELS: Record<ProfileSubpage, string> = {
  会员: '会员', 账号密码: '账号密码', 设置: '设置', 任务条: '任务条', 任务条困惑: '任务条困惑', 个人资料: '个人资料', 更换头像: '更换头像',
  昵称修改: '昵称修改', 手机号修改: '手机号修改', 邮箱绑定: '邮箱绑定', 实名认证: '实名认证',
  加入租户: '加入租户', 关于: '关于', 个人信息清单: '个人信息清单', 第三方共享清单: '第三方共享清单',
};
export const ORGANIZATION_SUBPAGE_LABELS: Record<OrganizationSubpage, string> = { scope: '日历可见范围', accounts: '部门账号管理', claim: '添加部门账号', todos: '组织待办' };
export const CALENDAR_SUBPAGE_LABELS: Record<CalendarSubpage, string> = { 日程编辑: '日程', 图片草稿: '图片草稿' };

// 允许从哪些页面进入该子页面（只约束“向下进入”的方向，返回一律由返回栈逐级处理）。
// 「我的」主页可进入 个人资料 / 设置 / 会员 三个入口；其余页面只能从各自唯一的上级进入。
const PROFILE_SUBPAGE_PARENT: Partial<Record<ProfileSubpage, ProfileSubpage[]>> = {
  个人资料: ['设置'],
  更换头像: ['个人资料'], 昵称修改: ['个人资料'], 手机号修改: ['个人资料'], 邮箱绑定: ['个人资料'], 实名认证: ['个人资料'],
  个人信息清单: ['设置'], 第三方共享清单: ['设置'], 关于: ['设置'], 账号密码: ['设置'], 加入租户: ['设置'], 任务条: ['设置'], 任务条困惑: ['设置', '任务条'],
};
const PROFILE_ROOT_PAGES: ProfileSubpage[] = ['个人资料', '设置', '会员'];
const ORGANIZATION_ROOT_PAGES: OrganizationSubpage[] = ['scope', 'accounts', 'todos'];
const ORGANIZATION_SUBPAGE_PARENT: Partial<Record<OrganizationSubpage, OrganizationSubpage[]>> = { claim: ['accounts'] };

export const initialRoute: AppRoute = { tab: DEFAULT_TAB, profileSubpage: null, organizationSubpage: null, calendarSubpage: null };
export const initialNavigation: NavigationState = { current: initialRoute, history: [], direction: 'forward' };

export function isSubpage(route: AppRoute) { return route.profileSubpage !== null || route.organizationSubpage !== null || route.calendarSubpage !== null || !!route.chatSubpage; }
export function routesEqual(a: AppRoute, b: AppRoute) { return a.tab === b.tab && a.profileSubpage === b.profileSubpage && a.organizationSubpage === b.organizationSubpage && a.calendarSubpage === b.calendarSubpage && (a.chatSubpage ?? null) === (b.chatSubpage ?? null); }
export function homeRoute(tab: AppTab): AppRoute { return { tab, profileSubpage: null, organizationSubpage: null, calendarSubpage: null }; }

/** 页面标题由层级决定：二级页显示页面名，一级页显示标签名。 */
export function routeTitle(route: AppRoute) {
  if (route.tab === '我的' && route.profileSubpage) return PROFILE_SUBPAGE_LABELS[route.profileSubpage];
  if (route.tab === '组织' && route.organizationSubpage) return ORGANIZATION_SUBPAGE_LABELS[route.organizationSubpage];
  if (route.tab === '日历' && route.calendarSubpage) return CALENDAR_SUBPAGE_LABELS[route.calendarSubpage];
  if (route.tab === '纪灵' && route.chatSubpage) return route.chatSubpage;
  return TAB_LABELS[route.tab];
}

/** 归一化：子页面只在所属标签内有效。 */
export function resolveRoute(input: RouteInput): AppRoute {
  return { tab: input.tab, profileSubpage: input.tab === '我的' ? input.profileSubpage ?? null : null, organizationSubpage: input.tab === '组织' ? input.organizationSubpage ?? null : null, calendarSubpage: input.tab === '日历' ? input.calendarSubpage ?? null : null, chatSubpage: input.tab === '纪灵' ? input.chatSubpage ?? null : null };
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
  if (to.organizationSubpage !== from.organizationSubpage) {
    if (!to.organizationSubpage) return true;
    return from.organizationSubpage === null
      ? ORGANIZATION_ROOT_PAGES.includes(to.organizationSubpage)
      : (ORGANIZATION_SUBPAGE_PARENT[to.organizationSubpage] || []).includes(from.organizationSubpage);
  }
  // 日历的「日程编辑」只能从日历主页进入，层级与「我的」入口页一致。
  if (to.calendarSubpage !== from.calendarSubpage) return !to.calendarSubpage || from.calendarSubpage === null || from.tab !== '日历' && from.calendarSubpage === null;
  return true;
}

export function navigate(state: NavigationState, input: RouteInput): NavigationState {
  const to = resolveRoute(input);
  if (routesEqual(to, state.current)) return state;
  // 回到本标签主页等同于逐级返回，不新增历史（即使当前就在主页，也保持不堆叠）。
  if (state.current.tab === to.tab && !isSubpage(to)) return back(state);
  if (!canNavigate(state.current, to)) return state;
  // 切到其他标签主页：压入当前页面，返回时回到切换前的页面。
  if (state.current.tab !== to.tab) return { current: to, history: [...state.history, state.current], direction: 'forward' };
  // 本标签内前进一级：子页面之间的跳级已由 canNavigate 拦截。
  return { current: to, history: [...state.history, state.current], direction: 'forward' };
}

export function navigateTab(state: NavigationState, tab: AppTab): NavigationState {
  if (state.current.tab === tab && !isSubpage(state.current)) return state;
  return navigate(state, { tab });
}

/**
 * 外部入口（任务条、通知）直达目标页：清空旧历史，不沿用上次停留的页面。
 * 组织待办属于组织标签的子页，保留组织首页作为返回层级。
 */
export function deepLinkNavigation(input: RouteInput): NavigationState {
  const current = resolveRoute(input);
  const history = current.tab === '组织' && current.organizationSubpage
    ? [homeRoute('组织')]
    : [];
  return { current, history, direction: 'forward' };
}

/** 逐级返回：先流程 / 子页面，再标签主页，最后日历首页。 */
export function back(state: NavigationState): NavigationState {
  if (state.history.length) return { current: state.history[state.history.length - 1], history: state.history.slice(0, -1), direction: 'back' };
  if (!routesEqual(state.current, initialRoute)) return { current: initialRoute, history: [], direction: 'back' };
  return state;
}

export function canGoBack(state: NavigationState) { return back(state) !== state; }
