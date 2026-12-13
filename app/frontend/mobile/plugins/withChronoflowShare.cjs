const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGE_MARKER = 'add(com.chronocloud.chronoflow.share.ChronoflowSharePackage())';
const WIDGET_MARKER = 'add(com.chronocloud.chronoflow.widget.ChronoWidgetPackage())';

/** 注册系统分享目标：截屏后点分享，分享面板中会出现「时纪流」。 */
module.exports = function withChronoflowShare(config) {
  config = withAndroidManifest(config, mod => {
    const app = mod.modResults.manifest.application[0];
    app.activity ||= [];
    if (!app.activity.some(item => item.$['android:name'] === '.share.ShareActivity')) {
      app.activity.push({
        $: {
          'android:name': '.share.ShareActivity',
          'android:exported': 'true',
          'android:label': '时纪流',
          'android:noHistory': 'true',
          'android:excludeFromRecents': 'true',
          'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'image/*' } }],
        }],
      });
    }
    return mod;
  });

  config = withMainApplication(config, mod => {
    const contents = mod.modResults.contents;
    if (contents.includes(PACKAGE_MARKER)) return mod;
    if (contents.includes(WIDGET_MARKER)) {
      mod.modResults.contents = contents.replace(
        WIDGET_MARKER,
        WIDGET_MARKER + '\n          ' + PACKAGE_MARKER,
      );
    } else {
      const anchor = 'PackageList(this).packages.apply {';
      if (!contents.includes(anchor)) {
        throw new Error('withChronoflowShare: MainApplication 中找不到注册位置。');
      }
      mod.modResults.contents = contents.replace(anchor, anchor + '\n          ' + PACKAGE_MARKER);
    }
    return mod;
  });

  return withDangerousMod(config, ['android', async mod => {
    const root = mod.modRequest.projectRoot;
    const android = mod.modRequest.platformProjectRoot;
    const javaTarget = path.join(android, 'app/src/main/java/com/chronocloud/chronoflow/share');
    fs.mkdirSync(javaTarget, { recursive: true });
    for (const name of [
      'ShareActivity.java',
      'ShareStore.java',
      'ChronoflowShareModule.java',
      'ChronoflowSharePackage.java',
    ]) {
      fs.copyFileSync(path.join(root, 'native/share', name), path.join(javaTarget, name));
    }
    return mod;
  }]);
};
