// TS 与原生规则漂移检查：阈值/标签从 shared/domain/urgency.ts 对照 Kotlin/Java 源文件。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { URGENCY_BANDS } from '../src/shared/domain/urgency.ts';
import { buildTaskBarPayload } from '../src/features/taskbar/model.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kotlin = readFileSync(path.join(root, 'native/taskbar/TaskBarModel.kt'), 'utf8');
const java = readFileSync(path.join(root, 'native/widget/ChronoWidget.java'), 'utf8');

const constants = {};
for (const match of kotlin.matchAll(/const val (\w+) = ([\d.]+)/g)) constants[match[1]] = Number(match[2]);
const bands = Array.from(kotlin.matchAll(/Band\((\w+), "([^"]+)", [^,]+, [^,]+, ([^)]+)\)/g));
assert.equal(bands.length, URGENCY_BANDS.length);
bands.forEach((match, index) => {
  const expected = URGENCY_BANDS[index];
  assert.equal(match[1], expected.id.toUpperCase());
  assert.equal(match[2], expected.label);
  const rawMax = match[3].trim();
  const hours = rawMax === 'Double.POSITIVE_INFINITY'
    ? Infinity
    : rawMax.endsWith('_MAX_HOURS') ? constants[rawMax] : Number(rawMax);
  assert.equal(hours, expected.maxHours, `${expected.id} 的阈值应与 shared/domain/urgency.ts 一致`);
});

// 任务条 payload version 必须与原生解析入口一致。
const payloadVersion = Number(/const val PAYLOAD_VERSION = (\d+)/.exec(kotlin)?.[1]);
assert.equal(buildTaskBarPayload({ events: [], todos: [], now: Date.now() }).version, payloadVersion);

// 任务条时间标签必须使用 24 小时制，中午 12 点显示「12:00」而不是 12 小时制的 0/12 点。
assert.match(kotlin, /Calendar\.HOUR_OF_DAY/);
assert.match(kotlin, /"%02d:%02d"\.format\(target\.get\(Calendar\.HOUR_OF_DAY\), target\.get\(Calendar\.MINUTE\)\)/);
assert.doesNotMatch(kotlin, /Calendar\.AM_PM|Calendar\.HOUR\b/);

// Android 组件的日期/时间标签与排序语义必须与 shared/domain/widgetDisplay.ts 对齐。
assert.match(java, /private static String shortDayLabel\(Date date, Date now\) \{[\s\S]*?if \(key\.equals\(dayKey\(now\)\)\) return timeLabel\(date\);[\s\S]*?return "明天";[\s\S]*?"M\/d"/);
assert.match(java, /private static String dayLabel\(Date date, Date now\) \{[\s\S]*?return "今天";[\s\S]*?return "明天";[\s\S]*?"M月d日"/);
assert.match(java, /futureEvents\.sort[\s\S]*?pastEvents\.sort[\s\S]*?orderedEvents\.addAll\(pastEvents\)/);
assert.match(java, /shortDayLabel\(at, now\)/);

// L-10：日程行必须展示地点名（不含备注/地址）与具体时间。
assert.match(java, /private static String eventMeta\(JSONObject event, Date at, Date now\) \{[\s\S]*?event\.optString\("placeName", ""\)/);
assert.match(java, /views\.setTextViewText\(EVENT_METAS\[i\], eventMeta\(event, at, now\)\)/);
assert.doesNotMatch(java, /optString\("address"\)/);
assert.doesNotMatch(java, /optString\("notes"\)/);

// 已删除的组织功能枚举不应从原生契约回流。
const taskbarTs = readFileSync(path.join(root, 'src/features/taskbar/native.ts'), 'utf8');
assert.doesNotMatch(taskbarTs, /organization/i);
assert.doesNotMatch(kotlin, /organization/i);
console.log('native rule parity tests passed');
