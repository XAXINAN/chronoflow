const fs = require('node:fs');
const path = require('node:path');
const base = require('./app.json').expo;

function resolveServicesFile(envName, fallbackName) {
  const configured = process.env[envName];
  if (configured) {
    const absolute = path.isAbsolute(configured) ? configured : path.resolve(__dirname, configured);
    if (!fs.existsSync(absolute)) {
      throw new Error(`${envName} 指向的推送配置文件不存在：${absolute}`);
    }
    return absolute;
  }
  const fallback = path.resolve(__dirname, fallbackName);
  return fs.existsSync(fallback) ? fallback : null;
}

const googleServicesFile = resolveServicesFile('GOOGLE_SERVICES_JSON', 'google-services.json');
const googleServiceInfoPlist = resolveServicesFile('GOOGLE_IOS_SERVICES_FILE', 'GoogleService-Info.plist');
const notificationMode = process.env.CHRONOFLOW_NOTIFICATION_MODE === 'production'
  || process.env.EAS_BUILD_PROFILE === 'production'
  ? 'production'
  : 'development';

const plugins = (base.plugins || []).map(entry => {
  const name = Array.isArray(entry) ? entry[0] : entry;
  if (name !== 'expo-notifications') return entry;
  const options = Array.isArray(entry) ? entry[1] : {};
  return ['expo-notifications', {
    ...options,
    defaultChannel: 'chronoflow-groups-private',
    mode: notificationMode,
  }];
});

module.exports = {
  ...base,
  updates: { enabled: false },
  android: {
    ...base.android,
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  ios: {
    ...base.ios,
    ...(googleServiceInfoPlist ? { googleServicesFile: googleServiceInfoPlist } : {}),
  },
  plugins,
};
