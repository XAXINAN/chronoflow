import assert from 'node:assert/strict';
import { parseDeepLink } from '../src/app/deepLink.ts';
import { deepLinkNavigation, initialNavigation, navigate } from '../src/app/navigation.ts';

assert.deepEqual(parseDeepLink('chronoflow://calendar?date=2026-12-14&focus=personal-event:12'), {
  route: { tab: '日历' },
  date: '2026-12-14',
  focus: { kind: 'event', source: 'personal', id: 12 },
});
assert.deepEqual(parseDeepLink('exp+chronoflow://todos?focus=personal-todo:7'), {
  route: { tab: '待办' },
  date: null,
  focus: { kind: 'todo', source: 'personal', id: 7 },
});
assert.deepEqual(parseDeepLink('chronoflow://organization/todos?focus=organization-todo:9'), {
  route: { tab: '组织', organizationSubpage: 'todos' },
  date: null,
  focus: { kind: 'todo', source: 'organization', id: 9 },
});
assert.deepEqual(parseDeepLink('chronoflow://calendar?date=2026-12-18&focus=organization-event:4'), {
  route: { tab: '日历' },
  date: '2026-12-18',
  focus: { kind: 'event', source: 'organization', id: 4 },
});
assert.deepEqual(parseDeepLink('chronoflow://tasks'), { route: { tab: '日历' }, date: null, focus: null });
assert.deepEqual(parseDeepLink('chronoflow://organization'), { route: { tab: '组织' }, date: null, focus: null });

assert.equal(parseDeepLink('https://chronocloud.top/calendar?focus=personal-event:1'), null);
assert.equal(parseDeepLink('chronoflow://unknown?focus=personal-event:1'), null);
assert.equal(parseDeepLink('chronoflow://todos?focus=personal-todo'), null);
assert.equal(parseDeepLink('chronoflow://todos?focus=personal-todo:0'), null);
assert.equal(parseDeepLink('chronoflow://calendar?date=2026-02-30'), null);
assert.equal(parseDeepLink('chronoflow://calendar?date=tomorrow'), null);
assert.equal(parseDeepLink(null), null);

// 深链必须直接替换页面，不沿用之前停留的组织待办页。
let state = navigate(initialNavigation, { tab: '组织', organizationSubpage: 'todos' });
state = deepLinkNavigation({ tab: '日历' });
assert.equal(state.current.tab, '日历');
assert.equal(state.current.organizationSubpage, null);
assert.equal(state.history.length, 0);

const orgTodo = deepLinkNavigation({ tab: '组织', organizationSubpage: 'todos' });
assert.equal(orgTodo.current.organizationSubpage, 'todos');
assert.equal(orgTodo.history[0].tab, '组织', '从组织待办返回应回到组织首页');

console.log('deep link tests passed');
