// 「我的 → 公告」子页面：即使弹窗提醒不再出现，公告仍可查看；软件更新公告仍可走应用内更新。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const Module = require('node:module');
const React = require('react');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.IS_REACT_NATIVE_TEST_ENVIRONMENT = true;
const { act, create } = require('react-test-renderer');

for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}

const openedUrls = [];
let activeAnnouncements = [];
const rnStub = {
  Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator',
  Linking: { openURL: async url => { openedUrls.push(url); } },
  AppState: { addEventListener: () => ({ remove() {} }) },
  StyleSheet: { create: styles => styles, absoluteFill: {} },
};
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'react-native') return rnStub;
  if (request.replaceAll('\\', '/').endsWith('shared/styles/appStyles')) return { styles: {} };
  if (request.replaceAll('\\', '/').endsWith('/updates/softwareUpdateModule')) return { pauseUpdate: async () => {} };
  return originalLoad.call(this, request, parent, isMain);
};
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify(activeAnnouncements), {
  status: 200, headers: { 'Content-Type': 'application/json' },
});

const here = path.dirname(fileURLToPath(import.meta.url));
const { AnnouncementInboxScreen } = require(path.join(here, '..', 'src', 'features', 'announcements', 'AnnouncementInboxScreen.tsx'));

function button(renderer, label) {
  return renderer.root.find(node => node.type === 'Pressable' && node.props.accessibilityLabel === label);
}
function text(renderer, value) {
  return renderer.root.findAll(node => node.type === 'Text' && node.props.children === value).length > 0;
}
async function flush(renderer, update, versionCode = 11) {
  await act(async () => {
    if (!renderer) renderer = create(React.createElement(AnnouncementInboxScreen, { update, versionCode }));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  return renderer;
}
const notice = {
  id: 1, kind: 'notice', level: 'info', title: '服务公告', body: '系统维护通知', dismissible: true,
};
const staleUpdate = {
  id: 2, kind: 'software_update', level: 'warning', title: '旧版更新公告', body: '请升级到最新版。', dismissible: true,
  update: { version: '0.0.10', version_code: 11, size_bytes: 12, deltas: [], sha256: 'a'.repeat(64), download_url: 'https://chronocloud.top/x.apk', notes: '', platform: 'android' },
};
const baseUpdate = {
  updateInfo: null, updateChecked: true, downloadStatus: { state: 'idle' }, plannedDownloadBytes: 0,
  downloadAppUpdate: async () => {}, installAppUpdate: async () => {},
};

test('公告子页面展示已关闭提醒的公告，并可打开详情', async () => {
  activeAnnouncements = [notice, staleUpdate];
  const update = { ...baseUpdate, updateInfo: { version: '0.0.10', version_code: 11 } };
  let renderer = await flush(null, update);
  assert.equal(text(renderer, '服务公告'), true);
  assert.equal(text(renderer, '系统维护通知'), true);
  assert.equal(text(renderer, '旧版更新公告'), true, '已是最新版本时仍能查看旧公告');
  assert.equal(text(renderer, '当前已是最新版本，无需更新。'), true);
  assert.throws(() => button(renderer, '查看并更新软件公告'));
  await act(async () => { button(renderer, '查看公告：服务公告').props.onPress(); });
  assert.equal(text(renderer, '系统维护通知'), true);
  assert.ok(button(renderer, '稍后'));
  await act(async () => { button(renderer, '稍后').props.onPress(); });
  act(() => renderer.unmount());
});

test('公告子页面的软件更新公告支持应用内下载', async () => {
  activeAnnouncements = [staleUpdate];
  let downloads = 0;
  const update = {
    ...baseUpdate,
    updateInfo: { version: '0.0.10', version_code: 11, size_bytes: 12, deltas: [], sha256: 'a'.repeat(64), download_url: 'https://chronocloud.top/x.apk', notes: '' },
    downloadStatus: { state: 'idle', downloaded: 0, total: 12, url: '', hash: '', error: '' },
    downloadAppUpdate: async () => { downloads += 1; },
  };
  let renderer = await flush(null, update, 10);
  assert.equal(text(renderer, '查看并更新'), true);
  await act(async () => { button(renderer, '查看并更新软件公告').props.onPress(); });
  await act(async () => { button(renderer, '下载更新').props.onPress(); });
  assert.equal(downloads, 1);
  assert.deepEqual(openedUrls, [], '软件更新公告必须走应用内更新');
  act(() => renderer.unmount());
});

process.on('exit', () => { globalThis.fetch = originalFetch; });
