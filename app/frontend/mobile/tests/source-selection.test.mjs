import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_CONTENT_SOURCE_FILTER,
  allVisibleSourcesSelected,
  filterMixedContent,
  isAllContentSourcesSelected,
  matchesContentFilter,
  pruneContentSourceFilter,
  sourceFilterLabel,
  sourceFilterSummary,
  toggleAllVisibleSources,
  toggleGroupSource,
  togglePersonalSource,
  visibleSourceGroups,
} from '../src/features/groups/sourceSelection.ts';
import {
  PERSONAL_SOURCE_IDENTITY,
  contentSourceIdentity,
  contentSourceLabel,
  groupSourceIdentity,
} from '../src/features/groups/groupIdentity.ts';

const groups = [
  { id: 1, name: '产品组' },
  { id: 2, name: 'QA_UI_Group_2215' },
  { id: 3, name: '周末徒步' },
];

assert.deepEqual(ALL_CONTENT_SOURCE_FILTER, { personal: true, groupIds: null });
assert.equal(isAllContentSourcesSelected(ALL_CONTENT_SOURCE_FILTER, groups), true);
assert.equal(matchesContentFilter({ source: 'personal' }, ALL_CONTENT_SOURCE_FILTER), true);
assert.equal(matchesContentFilter({ source: 'group', group_id: 2 }, ALL_CONTENT_SOURCE_FILTER), true);

const combined = { personal: true, groupIds: [1, 3] };
assert.equal(matchesContentFilter({ source: 'personal' }, combined), true);
assert.equal(matchesContentFilter({ source: 'group', group_id: 1 }, combined), true);
assert.equal(matchesContentFilter({ source: 'group', group_id: 2 }, combined), false);
assert.deepEqual(filterMixedContent([
  { id: 1, source: 'personal' },
  { id: 2, source: 'group', group_id: 1 },
  { id: 3, source: 'group', group_id: 2 },
], combined).map(item => item.id), [1, 2]);

assert.equal(sourceFilterLabel(ALL_CONTENT_SOURCE_FILTER, groups), '全部');
assert.equal(sourceFilterLabel({ personal: false, groupIds: null }, groups), '全部群组');
assert.equal(sourceFilterLabel({ personal: false, groupIds: [1] }, groups), '产品组');
assert.equal(sourceFilterLabel({ personal: false, groupIds: [1, 2] }, groups), '2 个群组');
assert.equal(sourceFilterLabel(combined, groups), '个人 + 2 群');
assert.equal(sourceFilterLabel({ personal: true, groupIds: [] }, groups), '个人');
assert.equal(sourceFilterLabel({ personal: false, groupIds: [] }, groups), '未选');
assert.equal(sourceFilterSummary(ALL_CONTENT_SOURCE_FILTER, groups, 6, '日程'), '全部来源 · 日程 6 项');
assert.equal(sourceFilterSummary(ALL_CONTENT_SOURCE_FILTER, groups, 8, '待办'), '全部来源 · 待办 8 项');
assert.equal(sourceFilterSummary({ personal: true, groupIds: [1] }, groups, 3, '日程'), '个人 + 1 群 · 日程 3 项');
assert.equal(sourceFilterSummary(combined, groups, 4, '待办'), '个人 + 2 群 · 待办 4 项');
assert.equal(sourceFilterSummary({ personal: false, groupIds: [1] }, groups, 2, '日程'), '产品组 · 日程 2 项');
assert.equal(sourceFilterSummary({ personal: false, groupIds: [] }, groups, 0, '日程'), '未选择来源');

assert.deepEqual(toggleGroupSource(ALL_CONTENT_SOURCE_FILTER, 2, groups), { personal: true, groupIds: [1, 3] });
assert.deepEqual(toggleGroupSource({ personal: true, groupIds: [1, 3] }, 2, groups), { personal: true, groupIds: null });
assert.deepEqual(togglePersonalSource(combined), { personal: false, groupIds: [1, 3] });

assert.deepEqual(visibleSourceGroups(groups, ' qa ').map(group => group.id), [2]);
assert.equal(allVisibleSourcesSelected(ALL_CONTENT_SOURCE_FILTER, groups, 'qa'), true);
const afterSearchClear = toggleAllVisibleSources(ALL_CONTENT_SOURCE_FILTER, groups, 'qa');
assert.deepEqual(afterSearchClear, { personal: true, groupIds: [1, 3] });
assert.equal(allVisibleSourcesSelected(afterSearchClear, groups, 'qa'), false);
assert.deepEqual(toggleAllVisibleSources(afterSearchClear, groups, 'qa'), ALL_CONTENT_SOURCE_FILTER);
assert.deepEqual(toggleAllVisibleSources({ personal: false, groupIds: null }, groups, 'qa'), { personal: false, groupIds: [1, 3] });
assert.deepEqual(toggleAllVisibleSources(ALL_CONTENT_SOURCE_FILTER, groups, ''), { personal: false, groupIds: [] });
assert.deepEqual(toggleAllVisibleSources({ personal: false, groupIds: [] }, groups, ''), ALL_CONTENT_SOURCE_FILTER);

assert.deepEqual(pruneContentSourceFilter({ personal: true, groupIds: [2, 9] }, groups), { personal: true, groupIds: [2] });
assert.deepEqual(pruneContentSourceFilter({ personal: false, groupIds: [9] }, groups), { personal: true, groupIds: [] });
assert.deepEqual(pruneContentSourceFilter({ personal: false, groupIds: [] }, groups), { personal: false, groupIds: [] });
assert.equal(pruneContentSourceFilter(ALL_CONTENT_SOURCE_FILTER, groups), ALL_CONTENT_SOURCE_FILTER);

assert.deepEqual(groupSourceIdentity(1), { rail: '#267D68', text: '#267D68' });
assert.deepEqual(groupSourceIdentity(2), { rail: '#4F6FD8', text: '#4F6FD8' });
assert.deepEqual(groupSourceIdentity(13), groupSourceIdentity(1));
assert.deepEqual(contentSourceIdentity(undefined, 3), PERSONAL_SOURCE_IDENTITY);
assert.equal(contentSourceLabel('personal'), '个人');
assert.equal(contentSourceLabel('group', '产品组'), '产品组');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFileSync(path.join(root, relative), 'utf8');
const sourceScreen = read('src/features/groups/SourceSelectionScreen.tsx');
assert.equal(/\bModal\b/.test(sourceScreen), false, '来源筛选必须是独立子页，不能用弹窗');
assert.match(sourceScreen, /搜索群组/);
assert.match(sourceScreen, /没有找到相关群组/);
assert.match(sourceScreen, /!hasQuery/);
assert.match(sourceScreen, /viewLabel/);
assert.match(read('src/app/AppContent.tsx'), /<SourceSelectionScreen/);

console.log('source selection tests passed');
