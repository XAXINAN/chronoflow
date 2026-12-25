import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(path.join(root, 'native/taskbar/TaskBarOverlayService.kt'), 'utf8');
assert.equal(source.includes('val barWidth = collapsedBarWidth() + TaskBarDrawing.dp(this@TaskBarOverlayService, HORIZONTAL_TOUCH_PADDING_DP * 2)'), true,
  '细条与完整胶囊必须共用固定窗口宽度，点击展开时窗口不能重新居中');
assert.equal(source.includes('val barHeight = TaskBarDrawing.dp(this@TaskBarOverlayService, FULL_TOUCH_TARGET_HEIGHT_DP)'), true,
  '细条与完整胶囊必须共用固定窗口高度和顶部锚点');
const compactView = `compactBarWidth() + TaskBarDrawing.dp(this@TaskBarOverlayService, HORIZONTAL_TOUCH_PADDING_DP * 2),
                    TaskBarDrawing.dp(this@TaskBarOverlayService, FULL_TOUCH_TARGET_HEIGHT_DP),`;
assert.equal(source.includes(compactView), true, '细条内容也使用完整触摸区高度，避免展开时纵向重排');
console.log('taskbar window geometry tests passed');
