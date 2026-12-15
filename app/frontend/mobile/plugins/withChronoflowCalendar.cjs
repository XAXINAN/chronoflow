const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGE_MARKER = 'add(com.chronocloud.chronoflow.calendar.ChronoflowCalendarPackage())';

/** 系统日历单向导出：声明读写权限，复制并注册原生 CalendarSyncModule。 */
module.exports = function withChronoflowCalendar(config) {
  config = withAndroidManifest(config, mod => {
    const manifest = mod.modResults.manifest;
    manifest['uses-permission'] ||= [];
    for (const name of ['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR']) {
      if (!manifest['uses-permission'].some(item => item.$['android:name'] === name)) {
        manifest['uses-permission'].push({ $: { 'android:name': name } });
      }
    }
    return mod;
  });

  config = withMainApplication(config, mod => {
    if (mod.modResults.contents.includes(PACKAGE_MARKER)) return mod;
    const anchor = 'PackageList(this).packages.apply {';
    if (!mod.modResults.contents.includes(anchor)) {
      throw new Error('withChronoflowCalendar: MainApplication 中找不到注册位置。');
    }
    mod.modResults.contents = mod.modResults.contents.replace(
      anchor,
      anchor + '\n          ' + PACKAGE_MARKER,
    );
    if (!mod.modResults.contents.includes(PACKAGE_MARKER)) {
      throw new Error('withChronoflowCalendar: 注册系统日历模块失败，MainApplication 内容未被修改。');
    }
    return mod;
  });

  return withDangerousMod(config, ['android', async mod => {
    const android = mod.modRequest.platformProjectRoot;
    const root = mod.modRequest.projectRoot;
    const target = path.join(android, 'app/src/main/java/com/chronocloud/chronoflow/calendar');
    fs.mkdirSync(target, { recursive: true });
    for (const name of ['CalendarSyncModule.java', 'ChronoflowCalendarPackage.java']) {
      fs.copyFileSync(path.join(root, 'native/calendar', name), path.join(target, name));
    }
    return mod;
  }]);
};
