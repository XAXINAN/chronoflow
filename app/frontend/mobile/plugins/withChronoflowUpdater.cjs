const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withChronoflowUpdater(config) {
  // 应用商店包由商店负责更新；自更新安装器和 REQUEST_INSTALL_PACKAGES
  // 会触发商店审核风险，因此商店构建不注入任何更新原生代码或权限。
  if (process.env.CHRONOFLOW_STORE_BUILD === '1') return config;

  config = withAndroidManifest(config, mod => {
    const manifest = mod.modResults.manifest;
    for (const name of ['android.permission.INTERNET', 'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_DATA_SYNC', 'android.permission.REQUEST_INSTALL_PACKAGES']) {
      if (!(manifest['uses-permission'] || []).some(p => p.$['android:name'] === name)) (manifest['uses-permission'] ||= []).push({ $: { 'android:name': name } });
    }
    const app = manifest.application[0];
    app.service ||= [];
    if (!app.service.some(s => s.$['android:name'] === '.update.UpdateService')) app.service.push({ $: { 'android:name': '.update.UpdateService', 'android:exported': 'false', 'android:foregroundServiceType': 'dataSync' } });
    app.provider ||= [];
    if (!app.provider.some(p => p.$['android:authorities'] === '${applicationId}.updater.fileprovider')) app.provider.push({ $: { 'android:name': 'androidx.core.content.FileProvider', 'android:authorities': '${applicationId}.updater.fileprovider', 'android:exported': 'false', 'android:grantUriPermissions': 'true' }, 'meta-data': [{ $: { 'android:name': 'android.support.FILE_PROVIDER_PATHS', 'android:resource': '@xml/chronoflow_update_paths' } }] });
    return mod;
  });
  config = withMainApplication(config, mod => {
    const marker = 'add(com.chronocloud.chronoflow.update.UpdatePackage())';
    if (mod.modResults.contents.includes(marker)) return mod;
    const anchor = 'PackageList(this).packages.apply {';
    if (!mod.modResults.contents.includes(anchor)) {
      // 静默跳过会生成缺少更新模块的安装包；模板变化时必须让预构建失败。
      throw new Error(
        'withChronoflowUpdater: MainApplication 中找不到 "' + anchor + '"，无法注册更新模块。' +
        'Expo 模板可能已变化，请更新插件插入点后再预构建。'
      );
    }
    mod.modResults.contents = mod.modResults.contents.replace(anchor, anchor + '\n          ' + marker);
    if (!mod.modResults.contents.includes(marker)) {
      throw new Error('withChronoflowUpdater: 注册更新模块失败，MainApplication 内容未被修改。');
    }
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const target = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java/com/chronocloud/chronoflow/update');
    fs.mkdirSync(target, { recursive: true });
    for (const name of ['UpdatePackage.java', 'UpdateModule.java', 'UpdateService.java', 'DeltaPatch.java']) fs.copyFileSync(path.join(mod.modRequest.projectRoot, 'native/update', name), path.join(target, name));
    const xml = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(xml, { recursive: true });
    fs.writeFileSync(path.join(xml, 'chronoflow_update_paths.xml'), '<?xml version="1.0" encoding="utf-8"?><paths xmlns:android="http://schemas.android.com/apk/res/android"><files-path name="updates" path="updates/" /></paths>');
    return mod;
  }]);
};
