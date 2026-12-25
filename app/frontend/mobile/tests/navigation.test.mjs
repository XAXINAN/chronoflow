import assert from 'node:assert/strict';
import { back, canNavigate, initialNavigation, navigate, navigateTab, routeTitle } from '../src/app/navigation.ts';

let state = navigate(initialNavigation, { tab: '我的' });
state = navigate(state, { tab: '我的', profileSubpage: '设置' });
state = navigate(state, { tab: '我的', profileSubpage: '账号密码' });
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
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '个人资料' }), true, '个人资料从设置进入');
assert.equal(canNavigate(inProfile.current, { tab: '我的', profileSubpage: '个人资料' }), true, '我的主页可以进入个人资料');
assert.equal(back(navigate(inProfile, { tab: '我的', profileSubpage: '个人资料' })).current.profileSubpage, null);
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '实名认证' }), false, '实名认证只能从个人资料进入');
const profilePage = navigate(inSettings, { tab: '我的', profileSubpage: '个人资料' });
assert.equal(canNavigate(profilePage.current, { tab: '我的', profileSubpage: '实名认证' }), true);
const numberPage = navigate(profilePage, { tab: '我的', profileSubpage: '时纪号修改' });
assert.equal(routeTitle(numberPage.current), '时纪号修改');
assert.equal(back(numberPage).current.profileSubpage, '个人资料');
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '时纪号修改' }), false);
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '会员' }), false, '设置 不能横跳到 会员');
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '关于' }), true, '设置 → 关于 属于向下进入');
const deep = navigate(navigate(inSettings, { tab: '我的', profileSubpage: '关于' }), { tab: '我的', profileSubpage: '昵称修改' });
assert.equal(deep.current.profileSubpage, '关于', '子页面之间不允许越级跳转，应保持不动');

// 从标签主页只能进入根入口页
assert.equal(canNavigate(inProfile.current, { tab: '我的', profileSubpage: '手机号修改' }), false, '不能越级进入三级页面');
assert.equal(navigate(inProfile, { tab: '我的', profileSubpage: '手机号修改' }).current.profileSubpage, null);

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
assert.equal(routeTitle({ tab: '我的', profileSubpage: '关于' }), '关于');
assert.equal(routeTitle({ tab: '日历', profileSubpage: null }), '日历');

// —— 不重复堆叠：连续进入同一页面不产生多级返回 ——
let stack = navigate(navigate(initialNavigation, { tab: '我的' }), { tab: '我的', profileSubpage: '设置' });
const depth = stack.history.length;
stack = navigate(stack, { tab: '我的', profileSubpage: '设置' });
assert.equal(stack.history.length, depth, '重复进入同一页面不应增加返回层级');
assert.equal(back(stack).current.profileSubpage, null, '一次返回即回到「我的」主页');

console.log('navigation history tests passed');

// 帮助直接从设置进入，返回设置。
let helpFlow = navigate(navigate(initialNavigation, { tab: '我的' }), { tab: '我的', profileSubpage: '设置' });
helpFlow = navigate(helpFlow, { tab: '我的', profileSubpage: '帮助' });
assert.equal(routeTitle(helpFlow.current), '帮助');
assert.equal(back(helpFlow).current.profileSubpage, '设置');

// 桌面组件只有设置入口，返回设置。
let widgetFlow = navigate(navigate(initialNavigation, { tab: '我的' }), { tab: '我的', profileSubpage: '设置' });
assert.equal(canNavigate(widgetFlow.current, { tab: '我的', profileSubpage: '桌面组件' }), true);
widgetFlow = navigate(widgetFlow, { tab: '我的', profileSubpage: '桌面组件' });
assert.equal(routeTitle(widgetFlow.current), '桌面小组件');
assert.equal(back(widgetFlow).current.profileSubpage, '设置');
assert.equal(canNavigate(inProfile.current, { tab: '我的', profileSubpage: '桌面组件' }), false);

let systemCalendarFlow = navigate(navigate(initialNavigation, { tab: '我的' }), { tab: '我的', profileSubpage: '设置' });
assert.equal(canNavigate(systemCalendarFlow.current, { tab: '我的', profileSubpage: '系统日历' }), true);
systemCalendarFlow = navigate(systemCalendarFlow, { tab: '我的', profileSubpage: '系统日历' });
assert.equal(routeTitle(systemCalendarFlow.current), '系统日历同步');
assert.equal(back(systemCalendarFlow).current.profileSubpage, '设置');
assert.equal(canNavigate(inProfile.current, { tab: '我的', profileSubpage: '系统日历' }), false);

// 公告是「我的」主页直接进入的根入口页，进入后可逐级返回。
let announcementFlow = navigate(inProfile, { tab: '我的', profileSubpage: '公告' });
assert.equal(announcementFlow.current.profileSubpage, '公告');
assert.equal(routeTitle(announcementFlow.current), '公告');
assert.equal(back(announcementFlow).current.profileSubpage, null);
assert.equal(canNavigate(inSettings.current, { tab: '我的', profileSubpage: '公告' }), false, '公告只能从我的主页进入');

