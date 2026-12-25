const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withChronoflowVoice(config) {
  config = withAndroidManifest(config, mod => {
    const manifest = mod.modResults.manifest;
    if (!(manifest['uses-permission'] || []).some(p => p.$['android:name'] === 'android.permission.RECORD_AUDIO')) {
      (manifest['uses-permission'] ||= []).push({ $: { 'android:name': 'android.permission.RECORD_AUDIO' } });
    }
    return mod;
  });
  config = withMainApplication(config, mod => {
    const marker = 'add(com.chronocloud.chronoflow.voice.VoiceStreamPackage())';
    if (mod.modResults.contents.includes(marker)) return mod;
    const anchor = 'PackageList(this).packages.apply {';
    if (!mod.modResults.contents.includes(anchor)) throw new Error('withChronoflowVoice: MainApplication anchor not found');
    mod.modResults.contents = mod.modResults.contents.replace(anchor, anchor + '\n          ' + marker);
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const target = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java/com/chronocloud/chronoflow/voice');
    fs.mkdirSync(target, { recursive: true });
    for (const name of ['VoiceStreamPackage.java', 'VoiceStreamModule.java']) {
      fs.copyFileSync(path.join(mod.modRequest.projectRoot, 'native/voice', name), path.join(target, name));
    }
    return mod;
  }]);
};
