const { withAndroidManifest, withMainApplication, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const MODULE_MARKER = 'add(com.chronocloud.chronoflow.widget.ChronoWidgetPackage())';
const UPDATER_MARKER = 'add(com.chronocloud.chronoflow.update.UpdatePackage())';

module.exports = function withChronoflowWidget(config) {
  config = withAndroidManifest(config, mod => {
    const app = mod.modResults.manifest.application[0];
    app.receiver ||= [];
    if (!app.receiver.some(item => item.$['android:name'] === '.widget.ChronoWidget')) {
      app.receiver.push({
        $: {
          'android:name': '.widget.ChronoWidget',
          'android:exported': 'true',
          'android:label': '时纪流',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
        'meta-data': [{
          $: {
            'android:name': 'android.appwidget.provider',
            'android:resource': '@xml/chrono_widget_info',
          },
        }],
      });
    }
    return mod;
  });

  config = withMainApplication(config, mod => {
    if (mod.modResults.contents.includes(MODULE_MARKER)) return mod;
    const contents = mod.modResults.contents;
    if (contents.includes(UPDATER_MARKER)) {
      mod.modResults.contents = contents.replace(UPDATER_MARKER, UPDATER_MARKER + '\n          ' + MODULE_MARKER);
    } else {
      const anchor = 'PackageList(this).packages.apply {';
      if (!contents.includes(anchor)) {
        throw new Error('withChronoflowWidget: MainApplication 中找不到 "' + anchor + '"，无法注册组件模块。');
      }
      mod.modResults.contents = contents.replace(anchor, anchor + '\n          ' + MODULE_MARKER);
    }
    if (!mod.modResults.contents.includes(MODULE_MARKER)) {
      throw new Error('withChronoflowWidget: 注册组件模块失败，MainApplication 内容未被修改。');
    }
    return mod;
  });

  return withDangerousMod(config, ['android', async mod => {
    const root = mod.modRequest.projectRoot;
    const android = mod.modRequest.platformProjectRoot;
    const javaTarget = path.join(android, 'app/src/main/java/com/chronocloud/chronoflow/widget');
    fs.mkdirSync(javaTarget, { recursive: true });
    for (const name of [
      'ChronoWidget.java',
      'ChronoWidgetModule.java',
      'ChronoWidgetPackage.java',
      'WidgetStore.java',
    ]) {
      fs.copyFileSync(path.join(root, 'native/widget', name), path.join(javaTarget, name));
    }
    const securityTarget = path.join(android, 'app/src/main/java/com/chronocloud/chronoflow/security');
    fs.mkdirSync(securityTarget, { recursive: true });
    fs.copyFileSync(
      path.join(root, 'native/security/SnapshotCipher.java'),
      path.join(securityTarget, 'SnapshotCipher.java'),
    );

    const res = path.join(android, 'app/src/main/res');
    const layout = path.join(res, 'layout');
    const xml = path.join(res, 'xml');
    const drawable = path.join(res, 'drawable');
    fs.mkdirSync(layout, { recursive: true });
    fs.mkdirSync(xml, { recursive: true });
    fs.mkdirSync(drawable, { recursive: true });
    fs.copyFileSync(path.join(root, 'native/widget/chrono_widget.xml'), path.join(layout, 'chrono_widget.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_widget_info.xml'), path.join(xml, 'chrono_widget_info.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_empty_calendar.xml'), path.join(drawable, 'chrono_empty_calendar.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_empty_todo.xml'), path.join(drawable, 'chrono_empty_todo.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_widget_bg.xml'), path.join(drawable, 'chrono_widget_bg.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_checkbox.xml'), path.join(drawable, 'chrono_checkbox.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_checkbox_checked.xml'), path.join(drawable, 'chrono_checkbox_checked.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_tab_group.xml'), path.join(drawable, 'chrono_tab_group.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_tab_active.xml'), path.join(drawable, 'chrono_tab_active.xml'));
    fs.copyFileSync(path.join(root, 'native/widget/chrono_tab_inactive.xml'), path.join(drawable, 'chrono_tab_inactive.xml'));
    return mod;
  }]);
};
