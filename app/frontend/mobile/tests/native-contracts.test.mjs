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
  { key: 'group-todo:3', kind: 'todo', source: 'group', id: 3 },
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
assert.match(contractsSource, /getKeepAliveEnabled\(\): Promise<boolean>;/);
assert.match(contractsSource, /setKeepAliveEnabled\(enabled: boolean\): Promise<boolean>;/);
const taskBarModuleKt = readFileSync(path.join(root, 'native/taskbar/TaskBarModule.kt'), 'utf8');
assert.match(taskBarModuleKt, /fun getKeepAliveEnabled\(promise: Promise\)/);
assert.match(taskBarModuleKt, /fun setKeepAliveEnabled\(enabled: Boolean, promise: Promise\)/);
const taskBarStoreKt = readFileSync(path.join(root, 'native/taskbar/TaskBarStore.kt'), 'utf8');
const taskBarClearBlock = taskBarStoreKt.slice(taskBarStoreKt.indexOf('fun clear(context: Context)'), taskBarStoreKt.indexOf('/** 原生手势/通知停止任务条时'));
assert.equal(taskBarClearBlock.includes('KEY_KEEP_ALIVE_ENABLED'), false);
const taskBarServiceKt = readFileSync(path.join(root, 'native/taskbar/TaskBarOverlayService.kt'), 'utf8');
assert.match(taskBarServiceKt, /\(intent == null \|\| intent\.action == ACTION_WATCHDOG\) && !TaskBarStore\.isKeepAliveEnabled\(this\)/);
assert.match(taskBarServiceKt, /return if \(TaskBarStore\.isKeepAliveEnabled\(this\)\) START_STICKY else START_NOT_STICKY/);
const datePickerPatch = readFileSync(path.join(root, 'patches/react-native-date-picker+5.0.13.patch'), 'utf8');
assert.match(datePickerPatch, /public boolean usesAmPm\(\)/);
assert.match(datePickerPatch, /\+\s+return false;/);
const lockScreenNotificationId = Number(taskBarServiceKt.match(/LOCK_SCREEN_NOTIFICATION_ID = (\d+)/)?.[1]);
const foregroundNotificationId = Number(taskBarServiceKt.match(/const val NOTIFICATION_ID = (\d+)/)?.[1]);
assert.ok(Number.isInteger(lockScreenNotificationId) && Number.isInteger(foregroundNotificationId));
assert.notEqual(lockScreenNotificationId, foregroundNotificationId, '锁屏通知 ID 不能与前台通知 ID 冲突');
assert.notEqual(lockScreenNotificationId, foregroundNotificationId + 1, '锁屏通知 ID 不能与前台通知切换 ID 冲突');
assert.match(taskBarServiceKt, /publishLockScreenTaskNotification\(snapshot\)/);
assert.match(taskBarServiceKt, /buildLockScreenTaskNotification\(/);
assert.match(taskBarServiceKt, /TaskBarFormatters\.groupLabel\(item, maxNameLength = 10\)/);
assert.match(taskBarServiceKt, /TaskBarFormatters\.groupLabel\(nearest, maxNameLength = null\)/);
assert.match(taskBarServiceKt, /card\.setOnClickPendingIntent\(rowIds\[index\], open\)/);
assert.match(taskBarServiceKt, /foregroundNotificationId = if \(oldId == NOTIFICATION_ID\) NOTIFICATION_ID \+ 1 else NOTIFICATION_ID/);
const formattersKt = readFileSync(path.join(root, 'native/taskbar/TaskBarFormatters.kt'), 'utf8');
assert.match(formattersKt, /return "群组 · \$shortName"/);
assert.match(formattersKt, /fun groupLabel\(item: TaskBarModel\.Item, maxNameLength: Int\? = 8\)/);
assert.match(formattersKt, /groupLabel\(item, maxNameLength = null\)/);
assert.match(formattersKt, /if \(maxNameLength == null \|\| name\.length <= maxNameLength\) return "群组 · \$name"/);
const restartReceiverKt = readFileSync(path.join(root, 'native/taskbar/TaskBarRestartReceiver.kt'), 'utf8');
assert.match(restartReceiverKt, /if \(!TaskBarStore\.isKeepAliveEnabled\(context\)\)/);
const settingsSource = readFileSync(path.join(root, 'src/features/taskbar/TaskBarSettingsScreen.tsx'), 'utf8');
assert.match(settingsSource, /电池优化可能清理任务条，建议设为不限制/);
assert.match(settingsSource, /label="悬浮窗"/);
assert.match(settingsSource, /label="通知权限"/);
assert.match(settingsSource, /label="使用情况访问"/);
assert.match(settingsSource, /label="电池优化"/);
assert.match(settingsSource, /label="本机后台设置"/);
assert.match(settingsSource, /permissionButton/);
assert.equal(settingsSource.includes('后台保活开关'), false, '后台保活开关应移除，默认自动开启');
assert.equal(settingsSource.includes('自动收起（可选）'), false);
assert.equal(settingsSource.includes('本机指引'), false, '设置页不再堆叠本机指引');
assert.equal(settingsSource.includes('普通应用无法绕过系统'), false);
assert.equal(settingsSource.includes('保留开机恢复与周期检查'), false);
const displayEntryIndex = settingsSource.indexOf('>显示入口</Text>');
const colorRulesIndex = settingsSource.indexOf('>五色规则</Text>');
const permissionSectionIndex = settingsSource.indexOf('>权限设置</Text>');
const keepAliveSectionIndex = settingsSource.indexOf('>后台保活</Text>');
const lockPrivacyIndex = settingsSource.indexOf('>锁屏与隐私</Text>');
const overlayRowIndex = settingsSource.indexOf('label="悬浮窗"');
const notificationRowIndex = settingsSource.indexOf('label="通知权限"');
const usageRowIndex = settingsSource.indexOf('label="使用情况访问"');
const batteryRowIndex = settingsSource.indexOf('label="电池优化"');
const backgroundRowIndex = settingsSource.indexOf('label="本机后台设置"');
assert.ok(
  displayEntryIndex < colorRulesIndex
    && colorRulesIndex < permissionSectionIndex
    && permissionSectionIndex < keepAliveSectionIndex
    && keepAliveSectionIndex < lockPrivacyIndex,
  '设置页应按显示入口、五色规则、权限设置、后台保活、锁屏隐私排序',
);
assert.ok(
  permissionSectionIndex < overlayRowIndex
    && overlayRowIndex < notificationRowIndex
    && notificationRowIndex < usageRowIndex,
  '权限设置应按悬浮窗、通知权限、使用情况访问排序',
);
assert.ok(
  keepAliveSectionIndex < batteryRowIndex && batteryRowIndex < backgroundRowIndex,
  '后台保活只保留电池优化与本机后台设置',
);
const useTaskBarSource = readFileSync(path.join(root, 'src/features/taskbar/useTaskBar.ts'), 'utf8');
assert.match(useTaskBarSource, /缺少悬浮窗权限/);
assert.match(useTaskBarSource, /缺少通知权限/);
assert.match(useTaskBarSource, /建议完成后台保活设置/);
assert.match(useTaskBarSource, /setTaskBarKeepAliveEnabled\(true\)/);
assert.match(useTaskBarSource, /preservePreferences = false/);
assert.match(useTaskBarSource, /if \(!preservePreferences\) await persistModes\(false, false\)/);
assert.equal(useTaskBarSource.includes('setKeepAliveEnabled: setKeepAlive'), false);
assert.match(settingsSource, /grantedLabel="已成功"/);
assert.match(settingsSource, /backgroundSettingsConfirmed/);
assert.match(useTaskBarSource, /TASK_BAR_BACKGROUND_SETTINGS_KEY/);
assert.match(useTaskBarSource, /已在本机后台管理中允许时纪流后台运行吗/);
const shareModuleJava = readFileSync(path.join(root, 'native/share/ChronoflowShareModule.java'), 'utf8');
assert.match(shareModuleJava, /void saveImageToGallery\(String path, String fileName, String mimeType, Promise promise\)/);
assert.match(shareModuleJava, /void shareImage\(String path, String mimeType, String fileName, Promise promise\)/);
assert.match(shareModuleJava, /FileSystemFileProvider/);
const imageViewerSource = readFileSync(path.join(root, 'src/shared/components/AttachmentImageViewer.tsx'), 'utf8');
assert.match(imageViewerSource, /saveAttachmentImage/);
assert.match(imageViewerSource, /shareAttachmentImage/);
assert.match(imageViewerSource, /runAction\('save'\)/);
assert.match(imageViewerSource, /runAction\('share'\)/);
assert.match(imageViewerSource, /accessibilityLabel="保存图片"/);
assert.match(imageViewerSource, /accessibilityLabel="分享图片"/);
assert.equal(imageViewerSource.includes('onLongPress'), false, '图片预览不再使用长按操作');
assert.equal(imageViewerSource.includes('openActions'), false, '图片预览不再弹出长按操作菜单');
assert.equal(imageViewerSource.includes('长按'), false, '图片预览不再提示长按保存或分享');
assert.equal(imageViewerSource.includes('保存到相册，或转发给其他应用'), false, '图片操作弹窗不再显示说明文字');
assert.equal(imageViewerSource.includes('primary: true'), false, '图片操作弹窗按钮颜色保持统一');
const eventEditorSource = readFileSync(path.join(root, 'src/features/calendar/EventEditorScreen.tsx'), 'utf8');
assert.equal(eventEditorSource.includes('至少填写一项'), false, '多余的时间提示文案应移除');
assert.equal(eventEditorSource.includes('toggleStartTime'), false, '开始时间改为必选，不再提供关闭开关');
assert.equal(eventEditorSource.includes('toggleEndTime'), false, '截止时间不再使用开关');
assert.match(eventEditorSource, /开始时间和截止时间/);
assert.equal(eventEditorSource.includes('提醒和重复以此为准'), false, '时间区域不再显示说明文字');
const eventControllerSource = readFileSync(path.join(root, 'src/features/calendar/useEventController.ts'), 'utf8');
assert.match(eventControllerSource, /const \[startAt, setStartAt\] = useState\(''\)/);
assert.equal(eventControllerSource.includes('localInput(selectedDateTime)'), false, '新建日程默认不预填开始时间');
assert.equal(eventControllerSource.includes('getHours() + 1'), false, '空时间选择器默认使用当前时间');
const groupEditorSource = readFileSync(path.join(root, 'src/features/groups/GroupContentEditor.tsx'), 'utf8');
assert.equal(groupEditorSource.includes('至少填写一项'), false, '群日程也应移除多余的时间提示文案');
assert.equal(groupEditorSource.includes('toggleStartDate'), false, '群日程开始时间改为必选');
assert.equal(groupEditorSource.includes('toggleEndDate'), false, '群日程截止时间不再使用开关');
assert.match(groupEditorSource, /开始时间和截止时间/);
assert.equal(groupEditorSource.includes('提醒和重复以此为准'), false, '群日程时间区域不再显示说明文字');
assert.match(groupEditorSource, /const defaultStart = editingEvent\?\.start_at \? new Date\(editingEvent\.start_at\) : null/);
assert.equal(groupEditorSource.includes('3_600_000'), false, '群日程空时间选择器默认使用当前时间');
const batchEditorSource = readFileSync(path.join(root, 'src/features/calendar/BatchEventEditor.tsx'), 'utf8');
assert.equal(batchEditorSource.includes('3_600_000'), false, '批量日程空时间选择器默认使用当前时间');
const updateModuleJava = readFileSync(path.join(root, 'native/update/UpdateModule.java'), 'utf8');
assert.match(updateModuleJava, /installedApkSha256\(Promise promise\)/);
const updateServiceJava = readFileSync(path.join(root, 'native/update/UpdateService.java'), 'utf8');
assert.match(updateServiceJava, /r\.baseHash\.equals\(DeltaPatch\.digest\(base\)\)/);
console.log('native contract tests passed');
