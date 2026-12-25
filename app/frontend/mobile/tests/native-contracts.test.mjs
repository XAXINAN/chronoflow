// 原生桥接契约：返回值的结构/版本校验集中在 shared/native/contracts.ts。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EMPTY_TASK_BAR_DISPLAY_MODES,
  EMPTY_UPDATE_STATUS,
  NATIVE_CONTRACT_VERSION,
  SHARE_READY_EVENT,
  parseCalendarDiagnostics,
  parseCalendarMappedKeys,
  parsePendingTaskBarCompletions,
  parseTaskBarDisplayModes,
  parseUpdateStatus,
  parseWidgetPendingActions,
  resolveNativeModule,
} from '../src/shared/native/contracts.ts';

assert.equal(NATIVE_CONTRACT_VERSION, 1);
assert.equal(SHARE_READY_EVENT, 'ChronoflowShareReady');

// 调用点断言被集中到 registry；非对象值按缺失处理。
const share = { consumePending: async () => null };
assert.equal(resolveNativeModule({ ChronoflowShare: share }, 'ChronoflowShare'), share);
assert.equal(resolveNativeModule({ ChronoflowShare: null }, 'ChronoflowShare'), null);
assert.equal(resolveNativeModule({}, 'ChronoflowTaskBar'), null);

const completed = [
  { key: 'personal-todo:1', kind: 'todo', source: 'personal', id: 1 },
  { key: 'personal-event:2', kind: 'event', source: 'personal', id: 2 },
];
assert.deepEqual(
  parsePendingTaskBarCompletions(JSON.stringify([
    ...completed,
    { key: 'bad', kind: 'todo', source: 'organization', id: 3 },
    { key: 'bad', kind: 'todo', source: 'personal', id: 0 },
    { key: 'bad', kind: 'other', source: 'personal', id: 4 },
    null,
  ])),
  completed,
);
assert.deepEqual(parsePendingTaskBarCompletions(''), []);
assert.deepEqual(parsePendingTaskBarCompletions('not json'), []);

assert.deepEqual(parseTaskBarDisplayModes(null), EMPTY_TASK_BAR_DISPLAY_MODES);
assert.deepEqual(
  parseTaskBarDisplayModes({ desktopEnabled: true, statusEnabled: false, running: true, overlayPermission: 'yes' }),
  {
    desktopEnabled: true,
    statusEnabled: false,
    configured: false,
    userStopped: false,
    running: true,
    overlayPermission: false,
  },
);

assert.deepEqual(
  parseCalendarDiagnostics(JSON.stringify({ readGranted: true, writeGranted: false, calendarId: 7 })),
  { readGranted: true, writeGranted: false, calendarId: 7 },
);
assert.equal(parseCalendarDiagnostics('not json'), null);
assert.equal(parseCalendarDiagnostics(JSON.stringify({ readGranted: true })), null);
assert.equal(parseCalendarDiagnostics(JSON.stringify({ readGranted: true, writeGranted: false, calendarId: '7' })), null);

assert.deepEqual(parseCalendarMappedKeys('["1", "2"]'), ['1', '2']);
assert.throws(() => parseCalendarMappedKeys('{"bad":true}'), /日历映射无效/);
assert.throws(() => parseCalendarMappedKeys('["1", 2]'), /日历映射无效/);

assert.deepEqual(parseWidgetPendingActions('[1, 2, "3", 4.5, null]'), [1, 2]);
assert.deepEqual(parseWidgetPendingActions('not json'), []);

const status = {
  state: 'downloading',
  downloaded: 1024,
  total: 4096,
  url: 'https://chronocloud.top/downloads/a.apk',
  hash: 'a'.repeat(64),
  error: '',
};
assert.deepEqual(parseUpdateStatus(status), status);
assert.equal(parseUpdateStatus({ ...status, state: 'unknown' }), null);
assert.equal(parseUpdateStatus({ ...status, downloaded: -1 }), null);
assert.equal(parseUpdateStatus({ ...status, url: 1 }), null);
assert.equal(parseUpdateStatus(null), null);
assert.deepEqual(EMPTY_UPDATE_STATUS, {
  state: 'idle',
  downloaded: 0,
  total: 0,
  url: '',
  hash: '',
  error: '',
});

// 更新桥接契约：本机 APK 摘要方法在 JS 契约与原生模块两端声明；
// UpdateService 在 baseHash 不匹配时回退完整包。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contractsSource = readFileSync(path.join(root, 'src/shared/native/contracts.ts'), 'utf8');
assert.match(contractsSource, /installedApkSha256\?\(\): Promise<string>;/);
const updateModuleJava = readFileSync(path.join(root, 'native/update/UpdateModule.java'), 'utf8');
assert.match(updateModuleJava, /installedApkSha256\(Promise promise\)/);
const updateServiceJava = readFileSync(path.join(root, 'native/update/UpdateService.java'), 'utf8');
assert.match(updateServiceJava, /r\.baseHash\.equals\(DeltaPatch\.digest\(base\)\)/);
console.log('native contract tests passed');
