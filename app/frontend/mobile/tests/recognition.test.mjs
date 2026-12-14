// 识别结果的纯函数映射与分级地点逻辑。
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'src', 'features');
const { parsedToDraft, toEventBody } = await import(path.join(src, 'calendar', 'recognition.ts'));

// 无地点 → 纯提醒：hasLocation=false、place_name=null，start_at 合并日期与时间。
const noLoc = parsedToDraft({ title: '开会', event_date: '2026-12-15', event_time: '09:00', location: null, remark: null });
assert.equal(noLoc.title, '开会');
assert.equal(noLoc.hasLocation, false);
assert.equal(noLoc.place_name, null);
assert.match(noLoc.start_at, /^2026-12-15T09:00/);

// 有地点文字 → 保留文本并去空白；坐标留空。
const withLoc = parsedToDraft({ title: '评审', event_date: '2026-12-16', event_time: '15:30', location: '  3号楼会议室 ', remark: ' 带材料 ' });
assert.equal(withLoc.hasLocation, true);
assert.equal(withLoc.place_name, '3号楼会议室');
assert.equal(withLoc.notes, '带材料');

// toEventBody：坐标与重复/提醒置空，地点按分级处理。
const body = toEventBody(withLoc);
assert.equal(body.place_name, '3号楼会议室');
assert.equal(body.latitude, null);
assert.equal(body.longitude, null);
assert.equal(body.recurrence, null);
assert.equal(body.reminder_minutes, null);

const bodyNoLoc = toEventBody(noLoc);
assert.equal(bodyNoLoc.place_name, null);
assert.equal(bodyNoLoc.title, '开会');

// 有地图选点 → 用选点名称 + 坐标保存（覆盖识别到的地点文字）。
const bodyPicked = toEventBody(withLoc, { name: '3号楼', latitude: 30.25, longitude: 120.17 });
assert.equal(bodyPicked.place_name, '3号楼');
assert.equal(bodyPicked.latitude, 30.25);
assert.equal(bodyPicked.longitude, 120.17);
