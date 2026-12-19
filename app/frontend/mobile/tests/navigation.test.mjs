import assert from 'node:assert/strict';
import { back, canNavigate, initialNavigation, navigate, navigateTab, routeTitle } from '../src/app/navigation.ts';

// —— 既有行为：组织 / 我的 内部逐级返回 ——
let state = navigate(initialNavigation, { tab: '组织' });
state = navigate(state, { tab: '组织', organizationSubpage: 'accounts' });
state = navigate(state, { tab: '组织', organizationSubpage: 'claim' });
state = back(state);
assert.equal(state.current.organizationSubpage, 'accounts');
state = back(state);
assert.equal(state.current.organizationSubpage, null);
state = navigate(state, { tab: '组织', organizationSubpage: 'scope' });
state = navigate(state, { tab: '我的' });
state = back(state);
assert.equal(state.current.tab, '组织');
assert.equal(state.current.organizationSubpage, 'scope');
state = back(state);
assert.equal(state.current.organizationSubpage, null);
state = navigate(state, { tab: '我的' });
state = navigate(state, { tab: '我的', profileSubpage: '设置' });
state = navigate(state, { tab: '我的', profileSubpage: '个人资料' });
state = back(state);
assert.equal(state.current.profileSubpage, '设置');
state = back(state);
assert.equal(state.current.profileSubpage, null);
assert.equal(navigate(state, { tab: '我的' }), state);

// —— 同一标签内回到主页等价于返回，不堆叠历史 ——
let repeated = navigate(initialNavigation, { tab: '我的' });
repeated = navigate(repeated, { tab: '我的', profileSubpage: '设置' });
repeated = navigate(repeated, { tab: '我的' });
assert.equal(repeated.current.profileSubpage, null);
// 历史里只保留标签根页面（日历），不会把 设置 与 我的主页 重复堆叠，再返回一次即回到日历。
assert.equal(repeated.history.length, 1, '回到标签主页不应重复堆叠历史');
assert.equal(repeated.history[0].tab, '日历');
assert.equal(back(repeated).current.tab, '日历', '从标签主页再返回一次应回到日历首页');

// —— 不允许在子页面之间横向跳级 ——
const inProfile = navigate(initialNavigation, { tab: '我的' });
const inSettings = navigate(inProfile, { tab: '我的', profileSubpage: '设置' });
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '个人资料' }), true, '设置 → 个人资料 属于向下进入');
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '会员' }), false, '设置 不能横跳到 会员');
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '关于' }), true, '设置 → 关于 属于向下进入');
const deep = navigate(navigate(inSettings, { tab: '我的', profileSubpage: '关于' }), { tab: '我的', profileSubpage: '更换头像' });
assert.equal(deep.current.profileSubpage, '关于', '子页面之间不允许越级跳转，应保持不动');

// 从标签主页只能进入根入口页
assert.equal(canNavigate(inProfile.current, { tab: '我的', profileSubpage: '手机号修改' }), false, '不能越级进入三级页面');
assert.equal(navigate(inProfile, { tab: '我的', profileSubpage: '手机号修改' }).current.profileSubpage, null);

// 子页面之间不能跨标签跳转
assert.equal(canNavigate(inSettings.current, { tab: '组织', organizationSubpage: 'accounts' }), false);
assert.equal(canNavigate(inSettings.current, { tab: '组织' }), true, '允许切到其他标签主页');

// 组织：添加部门账号 只能从 部门账号管理 进入
const orgHome = navigate(initialNavigation, { tab: '组织' });
assert.equal(canNavigate(orgHome.current, { tab: '组织', organizationSubpage: 'claim' }), false, '不能跳过部门账号管理直接申领');
assert.equal(navigate(orgHome, { tab: '组织', organizationSubpage: 'claim' }).current.organizationSubpage, null);
const orgAccounts = navigate(orgHome, { tab: '组织', organizationSubpage: 'accounts' });
assert.equal(canNavigate(orgAccounts.current, { tab: '组织', organizationSubpage: 'claim' }), true);

// —— 流程页面（设置 → 个人信息清单）沿同一流程进出 ——
let flow = navigate(initialNavigation, { tab: '我的' });
flow = navigate(flow, { tab: '我的', profileSubpage: '设置' });
flow = navigate(flow, { tab: '我的', profileSubpage: '个人信息清单' });
assert.equal(flow.current.profileSubpage, '个人信息清单');
flow = back(flow);
assert.equal(flow.current.profileSubpage, '设置', '返回后应回到清单所属的设置页');
flow = back(flow);
assert.equal(flow.current.profileSubpage, null);

// —— 标签切换后回到该标签主页，不会残留子页面 ——
let crossTab = navigate(initialNavigation, { tab: '我的' });
crossTab = navigate(crossTab, { tab: '我的', profileSubpage: '设置' });
crossTab = navigateTab(crossTab, '待办');
assert.equal(crossTab.current.tab, '待办');
assert.equal(crossTab.current.profileSubpage, null, '切标签进入该标签主页');
crossTab = navigateTab(crossTab, '我的');
assert.equal(crossTab.current.profileSubpage, null, '切回标签进入主页而不是残留子页面');

// —— 标题由层级决定 ——
assert.equal(routeTitle({ tab: '我的', profileSubpage: '关于', organizationSubpage: null }), '关于');
assert.equal(routeTitle({ tab: '组织', profileSubpage: null, organizationSubpage: 'claim' }), '添加部门账号');
assert.equal(routeTitle({ tab: '日历', profileSubpage: null, organizationSubpage: null }), '日历');

// —— 不重复堆叠：连续进入同一页面不产生多级返回 ——
let stack = navigate(navigate(initialNavigation, { tab: '我的' }), { tab: '我的', profileSubpage: '设置' });
const depth = stack.history.length;
stack = navigate(stack, { tab: '我的', profileSubpage: '设置' });
assert.equal(stack.history.length, depth, '重复进入同一页面不应增加返回层级');
assert.equal(back(stack).current.profileSubpage, null, '一次返回即回到「我的」主页');

console.log('navigation history tests passed');

// 纪灵图片草稿为二级页面，返回时回到纪灵主页。
let chat = navigate(initialNavigation, { tab: '纪灵' });
chat = navigate(chat, { tab: '纪灵', chatSubpage: '图片草稿' });
assert.equal(routeTitle(chat.current), '图片草稿');
assert.equal(back(chat).current.chatSubpage ?? null, null);
assert.equal(canNavigate(initialNavigation.current, { tab: '纪灵', chatSubpage: '图片草稿' }), false);

// 首页图片识别草稿从日历主页进入，返回首页。
let imageDraft = navigate(initialNavigation, { tab: '日历', calendarSubpage: '图片草稿' });
assert.equal(routeTitle(imageDraft.current), '图片草稿');
assert.equal(back(imageDraft).current.calendarSubpage, null);

// 「任务条困惑」可从 设置 与 顶部任务条 两处进入，返回时回到来源页。
let taskHelp = navigate(initialNavigation, { tab: '我的' });
taskHelp = navigate(taskHelp, { tab: '我的', profileSubpage: '设置' });
assert.equal(canNavigate(taskHelp.current, { tab: '我的', profileSubpage: '任务条困惑' }), true, '设置 → 任务条困惑 属于向下进入');
taskHelp = navigate(taskHelp, { tab: '我的', profileSubpage: '任务条困惑' });
assert.equal(taskHelp.current.profileSubpage, '任务条困惑');
assert.equal(routeTitle(taskHelp.current), '任务条困惑');
assert.equal(back(taskHelp).current.profileSubpage, '设置', '从任务条困惑返回应回到设置页');

let taskHelpFromSettings = navigate(initialNavigation, { tab: '我的' });
taskHelpFromSettings = navigate(taskHelpFromSettings, { tab: '我的', profileSubpage: '设置' });
taskHelpFromSettings = navigate(taskHelpFromSettings, { tab: '我的', profileSubpage: '任务条' });
assert.equal(routeTitle(taskHelpFromSettings.current), '任务条');
assert.equal(canNavigate(taskHelpFromSettings.current, { tab: '我的', profileSubpage: '任务条困惑' }), true, '顶部任务条 → 任务条困惑 属于向下进入');
taskHelpFromSettings = navigate(taskHelpFromSettings, { tab: '我的', profileSubpage: '任务条困惑' });
assert.equal(taskHelpFromSettings.current.profileSubpage, '任务条困惑');
assert.equal(back(taskHelpFromSettings).current.profileSubpage, '任务条', '从任务条困惑返回应回到顶部任务条页');

// 不能从「我的」主页越级进入任务条困惑
const profileHomeForHelp = navigate(initialNavigation, { tab: '我的' });
assert.equal(canNavigate(profileHomeForHelp.current, { tab: '我的', profileSubpage: '任务条困惑' }), false, '我的主页不能直接进入任务条困惑');
assert.equal(navigate(profileHomeForHelp, { tab: '我的', profileSubpage: '任务条困惑' }).current.profileSubpage, null);
