// 主页面接入转场后的交互回归：
// 转场期间只有正在进入的页面可以接收触摸；旧页面快照不能拦截事件。
// 当前页面也不能在动画结束时被重新挂载，否则会重复执行页面副作用并造成卡顿。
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
const { act, create: createRenderer } = require('react-test-renderer');

// PageTransition 用 TSX 编写；测试环境不加载 Metro，用 TypeScript 编译器只做转译。
for (const extension of ['.ts', '.tsx']) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(outputText, filename);
  };
}

const animations = [];
class TestAnimatedValue {
  constructor(value) { this.current = value; }
  setValue(value) { this.current = value; }
  interpolate(config) { return { current: this.current, ...config }; }
}

const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'react-native') {
    return {
      View: 'View',
      Animated: {
        Value: TestAnimatedValue,
        View: 'Animated.View',
        timing(value, config) {
          return {
            start(callback) { animations.push({ value, toValue: config.toValue, callback }); },
            stop() {},
          };
        },
      },
      Easing: { out: easing => easing, cubic: progress => progress },
      StyleSheet: { create: styles => styles, absoluteFill: {} },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const here = path.dirname(fileURLToPath(import.meta.url));
const { PageTransition } = require(path.join(here, '..', 'src', 'shared', 'components', 'PageTransition.tsx'));

const mounts = { A: 0, B: 0 };
function Probe({ label }) {
  const [instance] = React.useState(() => ++mounts[label]);
  return React.createElement('View', { testID: `page-${label}`, instance }, label);
}
function PageA() { return React.createElement(Probe, { label: 'A' }); }
function PageB() { return React.createElement(Probe, { label: 'B' }); }

function pageNode(renderer, label) {
  return renderer.root.find(node => typeof node.type === 'string' && node.props.testID === `page-${label}`);
}

function hasTouchBlockingAncestor(node) {
  for (let current = node; current; current = current.parent) {
    if (current.props?.pointerEvents === 'none') return true;
  }
  return false;
}

function finishAnimation() {
  const animation = animations.pop();
  assert.ok(animation, '路由切换应启动转场动画');
  act(() => {
    animation.value.setValue(animation.toValue);
    animation.callback({ finished: true });
  });
}

test('进入新页面时当前页仍可交互，旧页面快照不拦截触摸', () => {
  let renderer;
  act(() => {
    renderer = createRenderer(React.createElement(
      PageTransition,
      { routeKey: 'A', direction: 'forward', screenWidth: 400 },
      React.createElement(PageA),
    ));
  });

  act(() => {
    renderer.update(React.createElement(
      PageTransition,
      { routeKey: 'B', direction: 'forward', screenWidth: 400 },
      React.createElement(PageB),
    ));
  });

  assert.equal(hasTouchBlockingAncestor(pageNode(renderer, 'B')), false, '转场时正在进入的页面必须能接收点击');
  assert.equal(hasTouchBlockingAncestor(pageNode(renderer, 'A')), true, '旧页面快照不能被点击');

  finishAnimation();
  assert.equal(hasTouchBlockingAncestor(pageNode(renderer, 'B')), false, '转场结束后当前页必须可交互');
  act(() => renderer.unmount());
});

test('转场结束不会重新挂载正在进入的页面', () => {
  let renderer;
  act(() => {
    renderer = createRenderer(React.createElement(
      PageTransition,
      { routeKey: 'A', direction: 'forward', screenWidth: 400 },
      React.createElement(PageA),
    ));
  });
  const mountsBefore = mounts.B;
  act(() => {
    renderer.update(React.createElement(
      PageTransition,
      { routeKey: 'B', direction: 'back', screenWidth: 400 },
      React.createElement(PageB),
    ));
  });

  const instanceBefore = pageNode(renderer, 'B').props.instance;
  finishAnimation();
  const instanceAfter = pageNode(renderer, 'B').props.instance;

  assert.equal(instanceAfter, instanceBefore, '当前页面应在整个转场前后保持同一个挂载实例');
  assert.equal(mounts.B - mountsBefore, 1, '新页面只应挂载一次');
  act(() => renderer.unmount());
});
