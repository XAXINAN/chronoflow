// 顶栏必须属于页面内容本身，不能固定在外面：切换主页面时，搜索栏、待办标题、
// 统计返回按钮都要跟着各自的页面一起横向移动。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'src/app/AppContent.tsx'), 'utf8');

assert.match(source, /const topbar = [\s\S]*?<View style=\{styles\.appHeader\}>/, '顶栏应作为可随页面传递的节点');
assert.match(
  source,
  /const pageWithTopbar = <View style=\{\{ flex: 1 \}\}>\{topbar\}\{page\}<\/View>;/,
  '页面内容应和顶栏组成同一个转场子节点',
);
assert.match(
  source,
  /<PageTransition[\s\S]*?>\{pageWithTopbar\}<\/PageTransition>/,
  'PageTransition 的子节点必须包含顶栏',
);
assert.doesNotMatch(
  source,
  /keyboardVerticalOffset=\{statusBarOffset\}>\{tab !== '我的' && !editor && <View style=\{styles\.appHeader\}>/,
  '顶栏不能再固定地渲染在 PageTransition 外面',
);

console.log('page transition topbar tests passed');
