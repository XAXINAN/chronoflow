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
assert.equal(parseDeepLink('chronoflow://organization/todos?focus=organization-todo:9'), null);
assert.equal(parseDeepLink('chronoflow://calendar?focus=organization-event:4'), null);
assert.deepEqual(parseDeepLink('chronoflow://tasks'), { route: { tab: '日历' }, date: null, focus: null });

assert.equal(parseDeepLink('https://chronocloud.top/calendar?focus=personal-event:1'), null);
assert.equal(parseDeepLink('chronoflow://unknown?focus=personal-event:1'), null);
assert.equal(parseDeepLink('chronoflow://todos?focus=personal-todo'), null);
assert.equal(parseDeepLink('chronoflow://todos?focus=personal-todo:0'), null);
assert.equal(parseDeepLink('chronoflow://calendar?date=2026-02-30'), null);
assert.equal(parseDeepLink('chronoflow://calendar?date=tomorrow'), null);
assert.equal(parseDeepLink(null), null);

// 深链必须直接替换页面，不沿用之前停留的页面。
let state = navigate(initialNavigation, { tab: '待办' });
state = deepLinkNavigation({ tab: '日历' });
assert.equal(state.current.tab, '日历');
assert.equal(state.history.length, 0);

console.log('deep link tests passed');
