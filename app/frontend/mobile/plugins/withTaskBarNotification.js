const { withAndroidManifest, withDangerousMod, withMainApplication } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * 把 native/taskbar 写进 Expo prebuild 产物。
 * 源码不放在 android/ 下，因为 android/ 每次 prebuild 都可能重新生成。
 */
const JAVA_PACKAGE = 'com.chronocloud.chronoflow.taskbar';
const PACKAGE_CLASS = `${JAVA_PACKAGE}.TaskBarPackage`;
const RESTART_RECEIVER = `${JAVA_PACKAGE}.TaskBarRestartReceiver`;
const SOURCE_ROOT = path.join(__dirname, '..', 'native', 'taskbar');
const REQUIRED_PERMISSIONS = [
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
  'android.permission.PACKAGE_USAGE_STATS',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
];

function copyTree(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else fs.copyFileSync(from, to);
  }
}

function injectTaskBarPackage(contents) {
  let next = contents;
  if (!next.includes(`import ${PACKAGE_CLASS}`)) {
    if (next.includes('import expo.modules.ExpoReactHostFactory')) {
      next = next.replace(
        /^(import expo\.modules\.ExpoReactHostFactory)$/m,
        `$1\nimport ${PACKAGE_CLASS}`,
      );
    } else {
      next = next.replace(
        /^(class MainApplication)/m,
        `import ${PACKAGE_CLASS}\n\n$1`,
      );
    }
  }
  if (!next.includes(`import ${PACKAGE_CLASS}`)) {
    throw new Error('withTaskBarNotification: MainApplication 中找不到注册位置，无法导入 TaskBarPackage。');
  }
  if (!next.includes('add(TaskBarPackage())')) {
    next = next.replace(
      /PackageList\(this\)\.packages\.apply\s*\{/,
      'PackageList(this).packages.apply {\n          add(TaskBarPackage()) // [withTaskBarNotification]',
    );
  }
  if (!next.includes('add(TaskBarPackage())')) {
    throw new Error('withTaskBarNotification: MainApplication 中找不到 packages.apply 注册位置。');
  }
  return next;
}

function injectTaskBarManifest(manifest) {
  const permissions = manifest['uses-permission'] ?? [];
  for (const name of REQUIRED_PERMISSIONS) {
    if (!permissions.some(item => item.$?.['android:name'] === name)) {
      permissions.push({ $: { 'android:name': name } });
    }
  }
  manifest['uses-permission'] = permissions;

  // Android 11+ 需要显式声明 HOME 查询，否则无法可靠判断当前是否在桌面。
  const queries = manifest.queries ?? [];
  const query = queries[0] ?? {};
  const intents = query.intent ?? [];
  if (!intents.some(intent =>
    intent.action?.some(action => action.$?.['android:name'] === 'android.intent.action.MAIN')
    && intent.category?.some(category => category.$?.['android:name'] === 'android.intent.category.HOME')
  )) {
    intents.push({
      action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
      category: [{ $: { 'android:name': 'android.intent.category.HOME' } }],
    });
  }
  query.intent = intents;
  if (queries.length === 0) queries.push(query);
  manifest.queries = queries;

  const application = manifest.application?.[0];
  if (!application) return manifest;
  const services = application.service ?? [];
  let service = services.find(item => item.$?.['android:name'] === `${JAVA_PACKAGE}.TaskBarOverlayService`);
  if (!service) {
    service = { $: { 'android:name': `${JAVA_PACKAGE}.TaskBarOverlayService` } };
    services.push(service);
  }
  service.$ = {
    ...service.$,
    'android:name': `${JAVA_PACKAGE}.TaskBarOverlayService`,
    'android:exported': 'false',
    'android:foregroundServiceType': 'specialUse',
    'android:stopWithTask': 'false',
  };
  const properties = service.property ?? [];
  if (!properties.some(item => item.$?.['android:name'] === 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE')) {
    properties.push({
      $: {
        'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
        'android:value': 'persistent taskbar overlay',
      },
    });
  }
  service.property = properties;
  application.service = services;

  // 国产 ROM 在划掉最近任务后可能连前台服务一起清掉。开机和应用更新经过这个
  // receiver 恢复；AlarmManager 周期看门狗直接恢复前台服务，用户关闭开关时取消。
  const receivers = application.receiver ?? [];
  let receiver = receivers.find(item => item.$?.['android:name'] === RESTART_RECEIVER);
  if (!receiver) {
    receiver = { $: { 'android:name': RESTART_RECEIVER } };
    receivers.push(receiver);
  }
  receiver.$ = {
    ...receiver.$,
    'android:name': RESTART_RECEIVER,
    // BOOT_COMPLETED / MY_PACKAGE_REPLACED 由系统进程投递，接收器必须允许系统访问。
    'android:exported': 'true',
    'android:enabled': 'true',
  };
  receiver['intent-filter'] = [{
    action: [
      { $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } },
      { $: { 'android:name': 'android.intent.action.MY_PACKAGE_REPLACED' } },
      { $: { 'android:name': 'android.intent.action.QUICKBOOT_POWERON' } },
      { $: { 'android:name': 'com.htc.intent.action.QUICKBOOT_POWERON' } },
    ],
  }];
  // 通知卡片的「完成」按钮走这个 receiver，和任务条共用同一份待办队列。
  const NOTIFICATION_RECEIVER = `${JAVA_PACKAGE}.TaskBarNotificationReceiver`;
  if (!receivers.some(item => item.$?.['android:name'] === NOTIFICATION_RECEIVER)) {
    receivers.push({ $: { 'android:name': NOTIFICATION_RECEIVER, 'android:exported': 'false' } });
  }

  application.receiver = receivers;
  return manifest;
}

module.exports = function withTaskBarNotification(config) {
  config = withDangerousMod(config, [
    'android',
    async cfg => {
      const projectRoot = cfg.modRequest.platformProjectRoot;
      const javaRoot = path.join(projectRoot, 'app', 'src', 'main', 'java', ...JAVA_PACKAGE.split('.'));
      fs.mkdirSync(javaRoot, { recursive: true });
      for (const entry of fs.readdirSync(SOURCE_ROOT).filter(name => name.endsWith('.kt'))) {
        fs.copyFileSync(path.join(SOURCE_ROOT, entry), path.join(javaRoot, entry));
      }
      const securityRoot = path.join(projectRoot, 'app', 'src', 'main', 'java', 'com', 'chronocloud', 'chronoflow', 'security');
      fs.mkdirSync(securityRoot, { recursive: true });
      fs.copyFileSync(
        path.join(SOURCE_ROOT, '..', 'security', 'SnapshotCipher.java'),
        path.join(securityRoot, 'SnapshotCipher.java'),
      );
      copyTree(path.join(SOURCE_ROOT, 'res'), path.join(projectRoot, 'app', 'src', 'main', 'res'));
      return cfg;
    },
  ]);

  config = withMainApplication(config, cfg => {
    cfg.modResults.contents = injectTaskBarPackage(cfg.modResults.contents);
    return cfg;
  });

  return withAndroidManifest(config, cfg => {
    injectTaskBarManifest(cfg.modResults.manifest);
    return cfg;
  });
};

module.exports.injectTaskBarPackage = injectTaskBarPackage;
module.exports.injectTaskBarManifest = injectTaskBarManifest;
