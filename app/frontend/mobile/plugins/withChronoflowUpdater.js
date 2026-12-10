const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withChronoflowUpdater(config) {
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
    if (!mod.modResults.contents.includes('add(com.chronocloud.chronoflow.update.UpdatePackage())')) mod.modResults.contents = mod.modResults.contents.replace('PackageList(this).packages.apply {', 'PackageList(this).packages.apply {\n          add(com.chronocloud.chronoflow.update.UpdatePackage())');
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const target = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java/com/chronocloud/chronoflow/update');
    fs.mkdirSync(target, { recursive: true });
    for (const name of ['UpdatePackage.java', 'UpdateModule.java', 'UpdateService.java']) fs.copyFileSync(path.join(mod.modRequest.projectRoot, 'native/update', name), path.join(target, name));
    const xml = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(xml, { recursive: true });
    fs.writeFileSync(path.join(xml, 'chronoflow_update_paths.xml'), '<?xml version="1.0" encoding="utf-8"?><paths xmlns:android="http://schemas.android.com/apk/res/android"><files-path name="updates" path="updates/" /></paths>');
    return mod;
  }]);
};
