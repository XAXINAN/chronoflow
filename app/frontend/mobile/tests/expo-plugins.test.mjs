import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { resolveConfigPluginFunction } = require('@expo/config-plugins/build/utils/plugin-resolver');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(path.join(root, 'app.json'), 'utf8'));
const localPlugins = config.expo.plugins.map(entry => Array.isArray(entry) ? entry[0] : entry)
  .filter(entry => typeof entry === 'string' && entry.startsWith('./plugins/'));
assert.equal(localPlugins.length, 8);
assert.equal(localPlugins.includes('./plugins/withTaskBarNotification'), true);
assert.equal(localPlugins.includes('./plugins/withChronoflowCalendar.cjs'), true);
assert.equal(localPlugins.includes('./plugins/withChronoflowVoice.cjs'), true);
for (const reference of localPlugins) {
  assert.equal(typeof resolveConfigPluginFunction(root, reference), 'function');
}

const taskbar = resolveConfigPluginFunction(root, './plugins/withTaskBarNotification');
const taskbarConfig = taskbar({ name: 'test', slug: 'test' });
const taskbarManifest = await taskbarConfig.mods.android.manifest({
  modRequest: {},
  modResults: { manifest: { application: [{ $: {} }], 'uses-permission': [] } },
});
const taskbarApplication = taskbarManifest.modResults.manifest.application[0];
const restartReceiver = taskbarApplication.receiver.find(item =>
  item.$?.['android:name'] === 'com.chronocloud.chronoflow.taskbar.TaskBarRestartReceiver'
);
assert.equal(restartReceiver.$['android:exported'], 'true');
assert.equal(restartReceiver['intent-filter'][0].action.some(action => action.$['android:name'] === 'android.intent.action.BOOT_COMPLETED'), true);

// 任务条：MainApplication 注入必须幂等；模板或锚点不匹配时预构建必须失败，不能静默漏包。
const taskbarMain = taskbarConfig.mods.android.mainApplication;
const taskbarTemplate = 'class MainApplication : Application() {\n  override fun onCreate() {\n    super.onCreate()\n    PackageList(this).packages.apply {\n    }\n  }\n}\n';
const taskbarRegistered = await taskbarMain({ modRequest: {}, modResults: { contents: taskbarTemplate } });
assert.equal(taskbarRegistered.modResults.contents.match(/add\(TaskBarPackage\(\)\)/g)?.length, 1);
const taskbarAgain = await taskbarMain({ modRequest: {}, modResults: taskbarRegistered.modResults });
assert.equal(taskbarAgain.modResults.contents.match(/add\(TaskBarPackage\(\)\)/g)?.length, 1);
await assert.rejects(
  taskbarMain({ modRequest: {}, modResults: { contents: 'class MainApplication {}' } }),
  /withTaskBarNotification/,
  '任务条模板不匹配时应让预构建失败',
);
await assert.rejects(
  taskbarMain({ modRequest: {}, modResults: { contents: 'class MainApplication { /* no packages.apply */ }' } }),
  /withTaskBarNotification/,
  '任务条缺少 packages.apply 时应让预构建失败',
);

const signing = resolveConfigPluginFunction(root, './plugins/withChronoflowReleaseSigning.cjs');
const previous = process.env.CHRONOFLOW_STORE_BUILD;
try {
  for (const storeBuild of ['0', '1']) {
    process.env.CHRONOFLOW_STORE_BUILD = storeBuild;
    const config = signing({ name: 'test', slug: 'test' });
    const result = await config.mods.android.manifest({
      modRequest: {}, modResults: { manifest: { application: [{ $: {} }], 'uses-permission': [
        { $: { 'android:name': 'android.permission.CAMERA' } },
        { $: { 'android:name': 'android.permission.READ_EXTERNAL_STORAGE' } },
        { $: { 'android:name': 'android.permission.SYSTEM_ALERT_WINDOW' } },
      ] } },
    });
    const app = result.modResults.manifest.application[0].$;
    assert.equal(app['android:allowBackup'], 'false');
    assert.equal(app['android:usesCleartextTraffic'], 'false');
    const permissions = result.modResults.manifest['uses-permission'].map(item => item.$['android:name']);
    assert.equal(permissions.includes('android.permission.CAMERA'), true);
    assert.equal(permissions.includes('android.permission.READ_EXTERNAL_STORAGE'), storeBuild === '0');
    // 顶部任务条依赖悬浮窗；商店构建也不能把它当成多余权限删掉。
    assert.equal(permissions.includes('android.permission.SYSTEM_ALERT_WINDOW'), true);
  }
} finally {
  if (previous === undefined) delete process.env.CHRONOFLOW_STORE_BUILD;
  else process.env.CHRONOFLOW_STORE_BUILD = previous;
}

// 更新模块必须注册成功，且在模板不匹配时预构建失败，而不是静默生成缺少更新能力的包。
const updater = resolveConfigPluginFunction(root, './plugins/withChronoflowUpdater.cjs');
const mainApplication = updater({ name: 'test', slug: 'test' }).mods.android.mainApplication;
const marker = /add\(com\.chronocloud\.chronoflow\.update\.UpdatePackage\(\)\)/g;
const template = 'class MainApplication : Application() {\n  override fun onCreate() {\n    super.onCreate()\n    PackageList(this).packages.apply {\n    }\n  }\n}\n';
const registered = await mainApplication({ modRequest: {}, modResults: { contents: template } });
assert.equal(registered.modResults.contents.match(marker)?.length, 1);
const repeated = await mainApplication({ modRequest: {}, modResults: { contents: registered.modResults.contents } });
assert.equal(repeated.modResults.contents.match(marker)?.length, 1, '重复执行不应重复注册');
await assert.rejects(
  mainApplication({ modRequest: {}, modResults: { contents: 'class MainApplication {}' } }),
  /withChronoflowUpdater/,
  '模板不匹配时应让预构建失败',
);

// 系统分享：注册 ShareActivity 与原生模块，重复执行保持幂等。
const share = resolveConfigPluginFunction(root, './plugins/withChronoflowShare.cjs');
const shareMain = share({ name: 'test', slug: 'test' }).mods.android.mainApplication;
const shareRegistered = await shareMain({
  modRequest: {},
  modResults: { contents: registered.modResults.contents },
});
assert.equal(shareRegistered.modResults.contents.match(/ChronoflowSharePackage\(\)/g)?.length, 1);
const shareAgain = await shareMain({ modRequest: {}, modResults: shareRegistered.modResults });
assert.equal(shareAgain.modResults.contents.match(/ChronoflowSharePackage\(\)/g)?.length, 1);
const shareManifest = await share({ name: 'test', slug: 'test' }).mods.android.manifest({
  modRequest: {},
  modResults: { manifest: { application: [{ $: {} }] } },
});
const shareActivity = shareManifest.modResults.manifest.application[0].activity
  .find(item => item.$['android:name'] === '.share.ShareActivity');
assert.equal(shareActivity.$['android:exported'], 'true');
assert.equal(shareActivity['intent-filter'][0].data[0].$['android:mimeType'], 'image/*');

// 桌面组件：注册原生包和 AppWidget receiver，且重复执行保持幂等。
const widget = resolveConfigPluginFunction(root, './plugins/withChronoflowWidget.cjs');
const widgetMain = widget({ name: 'test', slug: 'test' }).mods.android.mainApplication;
const widgetRegistered = await widgetMain({
  modRequest: {},
  modResults: { contents: registered.modResults.contents },
});
assert.equal(widgetRegistered.modResults.contents.match(/ChronoWidgetPackage\(\)/g)?.length, 1);
const widgetAgain = await widgetMain({ modRequest: {}, modResults: widgetRegistered.modResults });
assert.equal(widgetAgain.modResults.contents.match(/ChronoWidgetPackage\(\)/g)?.length, 1);
const manifest = await widget({ name: 'test', slug: 'test' }).mods.android.manifest({
  modRequest: {},
  modResults: { manifest: { application: [{ $: {} }] } },
});
const receivers = manifest.modResults.manifest.application[0].receiver;
assert.equal(receivers.some(item => item.$['android:name'] === '.widget.ChronoWidget'), true);
// 商店包必须完全移除自更新安装器，不能只靠隐藏界面。
process.env.CHRONOFLOW_STORE_BUILD = '1';
try {
  const storeUpdater = updater({ name: 'test', slug: 'test' });
  assert.equal(storeUpdater.mods?.android?.manifest, undefined);
  assert.equal(storeUpdater.mods?.android?.mainApplication, undefined);
  assert.equal(storeUpdater.mods?.android?.dangerous, undefined);
} finally {
  if (previous === undefined) delete process.env.CHRONOFLOW_STORE_BUILD;
  else process.env.CHRONOFLOW_STORE_BUILD = previous;
}

// 系统日历：声明日历读写权限、注册原生包，重复执行保持幂等。
const calendar = resolveConfigPluginFunction(root, './plugins/withChronoflowCalendar.cjs');
const calendarMain = calendar({ name: 'test', slug: 'test' }).mods.android.mainApplication;
const calendarRegistered = await calendarMain({
  modRequest: {},
  modResults: { contents: registered.modResults.contents },
});
assert.equal(calendarRegistered.modResults.contents.match(/ChronoflowCalendarPackage\(\)/g)?.length, 1);
const calendarAgain = await calendarMain({ modRequest: {}, modResults: calendarRegistered.modResults });
assert.equal(calendarAgain.modResults.contents.match(/ChronoflowCalendarPackage\(\)/g)?.length, 1);
const calendarManifest = await calendar({ name: 'test', slug: 'test' }).mods.android.manifest({
  modRequest: {},
  modResults: { manifest: { application: [{ $: {} }], 'uses-permission': [] } },
});
const calendarPermissions = calendarManifest.modResults.manifest['uses-permission'].map(item => item.$['android:name']);
assert.equal(calendarPermissions.includes('android.permission.READ_CALENDAR'), true);
assert.equal(calendarPermissions.includes('android.permission.WRITE_CALENDAR'), true);
