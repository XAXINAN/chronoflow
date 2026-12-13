// 页面转场一致性测试：确保所有页面切换共用同一套方向语义。
//
// 这些断言锁定的是"为什么之前每个模块不一样"的根因：
//  - 子页面进入 direction 必须是 forward
//  - 返回 direction 必须是 back
//  - 切标签也是 forward
// 任何一处方向推导错了，视觉上就会和其他模块相反。
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const nav = await import(pathToFileURL(path.join(here, '..', 'src', 'app', 'navigation.ts')).href);

const { initialNavigation, navigate, navigateTab, back, homeRoute } = nav;

// 子页面只能从**本标签主页**逐级进入（跨标签直接进子页面会被拒绝）。
// 因此先切到「我的」主页，再进入「设置」。
const onMineHome = navigateTab(initialNavigation, '我的');
assert.equal(onMineHome.current.tab, '我的');
assert.equal(onMineHome.direction, 'forward', '切标签必须是 forward');

// 1) 进入「我的 → 设置」是前进。
const toSettings = navigate(onMineHome, { tab: '我的', profileSubpage: '设置' });
assert.equal(toSettings.current.profileSubpage, '设置', '从标签主页可进入根入口页');
assert.equal(toSettings.direction, 'forward', '进入子页面必须是 forward');

// 2) 从「设置」返回是后退。
const backFromSettings = back(toSettings);
assert.equal(backFromSettings.current.profileSubpage, null);
assert.equal(backFromSettings.direction, 'back', '返回必须是 back');

// 3) 再深入一层（设置 → 账号密码）仍是 forward。
const toPassword = navigate(toSettings, { tab: '我的', profileSubpage: '账号密码' });
assert.equal(toPassword.current.profileSubpage, '账号密码');
assert.equal(toPassword.direction, 'forward');

// 4) 逐级返回：账号密码 → 设置 → 主页。
const step1 = back(toPassword);
assert.equal(step1.current.profileSubpage, '设置');
assert.equal(step1.direction, 'back');
const step2 = back(step1);
assert.equal(step2.current.profileSubpage, null);
assert.equal(step2.direction, 'back');

// 5) 切标签是 forward，并能返回切换前的页面。
const toTodo = navigateTab(initialNavigation, '待办');
assert.equal(toTodo.current.tab, '待办');
assert.equal(toTodo.direction, 'forward', '切标签必须是 forward');
const backFromTodo = back(toTodo);
assert.equal(backFromTodo.current.tab, '日历');
assert.equal(backFromTodo.direction, 'back');

// 6) 「统计」这类从日历进入的页面同样是 forward / back。
const toStats = navigate(initialNavigation, { tab: '统计' });
assert.equal(toStats.current.tab, '统计');
assert.equal(toStats.direction, 'forward');
assert.equal(back(toStats).direction, 'back');

// 7) 组织子页面层级：主页 → scope（forward）→ 返回（back）。
const onOrgHome = navigateTab(initialNavigation, '组织');
const toOrgScope = navigate(onOrgHome, { tab: '组织', organizationSubpage: 'scope' });
assert.equal(toOrgScope.current.organizationSubpage, 'scope');
assert.equal(toOrgScope.direction, 'forward');
assert.equal(back(toOrgScope).direction, 'back');

// 8) 回到本标签主页等价于返回，方向必须一致为 back。
const homeAgain = navigate(toSettings, { tab: '我的' });
assert.equal(homeAgain.direction, 'back', '回到本标签主页应视为返回');

// 9) 越级进入被拒绝，且不改变方向。
const illegal = navigate(initialNavigation, { tab: '我的', profileSubpage: '手机号修改' });
assert.equal(illegal.direction, initialNavigation.direction, '越级进入应被忽略');
assert.deepEqual(illegal.current, initialNavigation.current);

// 10) 全部出栈后回到起点，且每一步都是 back。
let state = onMineHome;
for (const route of [{ profileSubpage: '设置' }, { profileSubpage: '账号密码' }]) {
  state = navigate(state, { tab: '我的', ...route });
  assert.equal(state.direction, 'forward');
  assert.ok(state.history.length > 0, '进入更深一层必须压栈');
}
let guard = 0;
while (state.history.length && guard < 20) {
  state = back(state);
  assert.equal(state.direction, 'back', '出栈时必须是 back');
  guard += 1;
}
assert.deepEqual(state.current, homeRoute('日历'), '逐级返回应回到日历首页');

console.log('navigation transition direction tests passed');
