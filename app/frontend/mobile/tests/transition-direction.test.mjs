// 转场方向：进入新页面从右切入，返回旧页面时旧页向右切出；
// 底部三个主标签按左右位置决定方向，而不是永远 forward。
import assert from 'node:assert/strict';
import {
  initialNavigation,
  navigateTab,
  pageTransitionDirection,
} from '../src/app/navigation.ts';

const home = { tab: '日历', profileSubpage: null, calendarSubpage: null, editor: false };

// 进入日程编辑属于进入新页面：即使导航状态里残留 back，也必须是 forward。
assert.equal(
  pageTransitionDirection(home, { ...home, editor: true }, 'back'),
  'forward',
  '进入新页面必须从右切入',
);
// 从日程编辑返回日历属于返回上一页：即使导航状态里残留 forward，也必须是 back。
assert.equal(
  pageTransitionDirection({ ...home, editor: true }, home, 'forward'),
  'back',
  '返回上一页必须向右切出',
);
// 其它由导航状态驱动的页面切换沿用导航给出的方向。
assert.equal(pageTransitionDirection(home, { ...home, tab: '待办' }, 'forward'), 'forward');
assert.equal(pageTransitionDirection(home, { ...home, tab: '我的' }, 'back'), 'back');
assert.equal(pageTransitionDirection(home, home, 'forward'), 'forward');
assert.equal(pageTransitionDirection(home, home, 'back', 'forward'), 'forward', '同一页面身份重复渲染时方向不能被导航状态翻转');

// 底部标签位置：日历(0) < 待办(1) < 我的(2)。
const toMine = navigateTab(initialNavigation, '我的');
assert.equal(toMine.direction, 'forward', '日历 → 我的：向右，从右切入');
assert.equal(navigateTab(toMine, '待办').direction, 'back', '我的 → 待办：向左，旧页向右切出');
assert.equal(navigateTab(toMine, '日历').direction, 'back', '我的 → 日历：向左，旧页向右切出');
const toTodo = navigateTab(initialNavigation, '待办');
assert.equal(navigateTab(toTodo, '我的').direction, 'forward', '待办 → 我的：向右，从右切入');
assert.equal(navigateTab(toTodo, '日历').direction, 'back', '待办 → 日历：向左，旧页向右切出');

// 与位置无关的统计页仍从日历进入、返回日历。
assert.equal(navigateTab(navigateTab(toMine, '待办'), '日历').direction, 'back');

console.log('transition direction tests passed');
