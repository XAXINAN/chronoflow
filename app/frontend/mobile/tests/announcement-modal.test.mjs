// 公告弹窗本身必须承载软件更新的应用内操作，不能退回外部浏览器下载。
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
const rnStub = {
  Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable',
  Linking: { openURL: async url => { openedUrls.push(url); } },
  StyleSheet: { create: styles => styles, absoluteFill: {} },
};
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'react-native') return rnStub;
  if (request.replaceAll('\\', '/').endsWith('shared/styles/appStyles')) return { styles: {} };
  return originalLoad.call(this, request, parent, isMain);
};

const here = path.dirname(fileURLToPath(import.meta.url));
const { AnnouncementModal } = require(path.join(here, '..', 'src', 'features', 'announcements', 'AnnouncementModal.tsx'));

const info = {
  platform: 'android', version: '0.0.10', version_code: 11,
  download_url: 'https://chronocloud.top/downloads/app-0.0.10.apk', sha256: 'a'.repeat(64),
  size_bytes: 12 * 1024 * 1024, notes: '应用内更新说明',
};
const status = state => ({ state, downloaded: 0, total: info.size_bytes, transferTotal: 6 * 1024 * 1024, url: info.download_url, hash: info.sha256, error: '' });
const updateAnnouncement = {
  id: 9, kind: 'software_update', level: 'warning', title: '时纪流 0.0.10 已发布',
  body: '修复更新体验。', dismissible: true,
};
const notice = {
  id: 8, kind: 'notice', level: 'info', title: '服务公告', body: '维护通知', dismissible: true,
  action_label: '查看详情', action_url: 'https://chronocloud.top/product.html',
};

function button(renderer, label) {
  return renderer.root.find(node => node.type === 'Pressable' && node.props.accessibilityLabel === label);
}

test('软件更新公告的下载、暂停、安装都走应用内更新控制器', () => {
  const calls = { start: 0, pause: 0, install: 0, dismiss: 0 };
  const update = (nextStatus, dismissible = true) => ({
    info, status: nextStatus, plannedBytes: 6 * 1024 * 1024,
    onStart: () => { calls.start += 1; }, onPause: () => { calls.pause += 1; },
    onInstall: () => { calls.install += 1; },
  });
  let renderer;
  act(() => { renderer = create(React.createElement(AnnouncementModal, {
    announcement: updateAnnouncement, update: update(status('idle')), onDismiss: () => { calls.dismiss += 1; },
  })); });
  act(() => button(renderer, '下载更新').props.onPress());
  assert.equal(calls.start, 1);
  assert.equal(openedUrls.length, 0, '软件更新公告不能打开外部链接');

  act(() => { renderer.update(React.createElement(AnnouncementModal, {
    announcement: updateAnnouncement, update: update(status('downloading')), onDismiss: () => { calls.dismiss += 1; },
  })); });
  act(() => button(renderer, '暂停下载').props.onPress());
  assert.equal(calls.pause, 1);
  act(() => button(renderer, '后台下载').props.onPress());
  assert.equal(calls.dismiss, 1);

  act(() => { renderer.update(React.createElement(AnnouncementModal, {
    announcement: updateAnnouncement, update: update(status('paused')), onDismiss: () => { calls.dismiss += 1; },
  })); });
  act(() => button(renderer, '继续下载').props.onPress());
  assert.equal(calls.start, 2);

  act(() => { renderer.update(React.createElement(AnnouncementModal, {
    announcement: updateAnnouncement, update: update(status('failed')), onDismiss: () => { calls.dismiss += 1; },
  })); });
  act(() => button(renderer, '重新下载').props.onPress());
  assert.equal(calls.start, 3);

  act(() => { renderer.update(React.createElement(AnnouncementModal, {
    announcement: updateAnnouncement, update: update(status('complete')), onDismiss: () => { calls.dismiss += 1; },
  })); });
  act(() => button(renderer, '立即安装').props.onPress());
  assert.equal(calls.install, 1);

  act(() => { renderer.update(React.createElement(AnnouncementModal, {
    announcement: { ...updateAnnouncement, dismissible: false }, update: update(status('idle'), false),
    onDismiss: () => { calls.dismiss += 1; },
  })); });
  assert.throws(() => button(renderer, '稍后'), '不可关闭的更新公告不能显示稍后按钮');
  act(() => renderer.unmount());
});

test('普通公告保留原有外链按钮', async () => {
  let dismissed = 0;
  let renderer;
  await act(async () => { renderer = create(React.createElement(AnnouncementModal, {
    announcement: notice, onDismiss: () => { dismissed += 1; },
  })); });
  await act(async () => { button(renderer, '查看详情').props.onPress(); });
  assert.equal(dismissed, 0);
  assert.deepEqual(openedUrls, ['https://chronocloud.top/product.html']);
  act(() => button(renderer, '稍后').props.onPress());
  assert.equal(dismissed, 1);
  act(() => renderer.unmount());
});
