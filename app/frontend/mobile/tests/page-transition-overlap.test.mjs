// 页面转场叠层回归测试：两页同时绘制时，上层页面必须有不透明的页面底色。
// 之前上层是 transparent，新页面（例如日程编辑）会透出底下的旧页面，造成文字/控件重叠。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'src/shared/components/PageTransition.tsx'), 'utf8');

assert.doesNotMatch(source, /backgroundColor:\s*['"]transparent['"]/, '转场层不得透明，否则旧页面会透出');
assert.match(source, /layer:\s*\{[^}]*backgroundColor:\s*themeTokens\.paper/, '转场快照层需要不透明的页面底色');
assert.match(source, /top:\s*\{[^}]*backgroundColor:\s*themeTokens\.paper/, '转场中的当前页需要不透明的页面底色');

console.log('page transition opaque layer tests passed');
