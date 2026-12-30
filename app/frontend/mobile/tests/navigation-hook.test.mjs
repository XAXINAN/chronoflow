import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { useAppNavigation } from '../src/app/useAppNavigation.ts';

const require = createRequire(import.meta.url);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { act, create } = require('react-test-renderer');

let navigation;
let leaveTodosCount = 0;

function Probe() {
  navigation = useAppNavigation(() => { leaveTodosCount += 1; });
  return null;
}

let renderer;
act(() => { renderer = create(React.createElement(Probe)); });
act(() => { navigation.navigateTab('待办'); });
assert.equal(navigation.tab, '待办');

// 热深链先 openDeepLink({ tab: '待办' })，随后再打开待办编辑页；
// 同标签深链不能触发离开待办清理，否则会把刚打开的编辑页关掉。
act(() => { navigation.openDeepLink({ tab: '待办' }); });
assert.equal(navigation.tab, '待办');
assert.equal(leaveTodosCount, 0);

act(() => { navigation.navigateTab('日历'); });
assert.equal(navigation.tab, '日历');
assert.equal(leaveTodosCount, 1);

renderer.unmount();
console.log('navigation hook tests passed');
