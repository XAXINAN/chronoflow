const { withAndroidStyles, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withChronoflowSplash(config) {
  config = withAndroidStyles(config, mod => {
    const styles = mod.modResults.resources.style || [];
    const splash = styles.find(style => style.$?.name === 'Theme.App.SplashScreen');
    if (!splash) throw new Error('Android splash screen theme was not found');
    const items = splash.item || (splash.item = []);
    const background = items.find(item => item.$?.name === 'android:windowBackground');
    if (background) background._ = '@drawable/chronoflow_splash';
    else items.push({ $: { name: 'android:windowBackground' }, _: '@drawable/chronoflow_splash' });
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const res = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
    const drawable = path.join(res, 'drawable');
    const nodpi = path.join(res, 'drawable-nodpi');
    fs.mkdirSync(drawable, { recursive: true });
    fs.mkdirSync(nodpi, { recursive: true });
    fs.copyFileSync(path.join(mod.modRequest.projectRoot, 'assets/icon.png'), path.join(nodpi, 'chronoflow_splash_icon.png'));
    fs.writeFileSync(path.join(drawable, 'chronoflow_splash.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n  <item><shape android:shape="rectangle"><solid android:color="#21221d" /></shape></item>\n  <item android:width="160dp" android:height="160dp" android:gravity="center">\n    <bitmap android:src="@drawable/chronoflow_splash_icon" android:gravity="fill" />\n  </item>\n</layer-list>\n`);
    return mod;
  }]);
};
