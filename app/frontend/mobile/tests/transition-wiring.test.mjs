// 转场接线测试：AppContent 必须把统一的 PageTransition 接到主页面（不仅测纯几何）。
// transition-geometry.test.mjs 只锁位置数学，这里锁「全 App 唯一转场真正被接上」。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appContent = readFileSync(path.join(root, 'src/app/AppContent.tsx'), 'utf8');

// 1) AppContent 引入共享的 PageTransition。
assert.match(appContent, /import\s*\{\s*PageTransition\s*\}\s*from\s*['"]\.\.\/shared\/components\/PageTransition['"]/);

// 2) 消费 useAppNavigation 返回的 direction，并推导包含日程编辑的最终转场方向。
assert.match(appContent, /navigationDirection/);

// 3) routeKey 必须传给 PageTransition，而不是只算不用。
assert.match(appContent, /<PageTransition[\s\S]*?routeKey=\{routeKey\}/);

// 4) direction 必须来自推导结果，而不是硬编码 forward/back。
assert.match(appContent, /pageTransitionDirection\(/);
assert.match(appContent, /<PageTransition[\s\S]*?direction=\{transitionDirectionRef\.current\}/);

// 5) 主页面切换不允许另写动画：AppContent 自身不得引入 Animated。
assert.doesNotMatch(appContent, /import\s*\{[^}]*\bAnimated\b[^}]*\}\s*from\s*['"]react-native['"]/);

console.log('page transition wiring tests passed');
