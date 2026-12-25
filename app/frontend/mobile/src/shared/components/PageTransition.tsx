import * as themeTokens from '../styles/theme';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { TRANSITION_DURATION, snapshotForTransition, transitionGeometry } from '../domain/transition';
import type { TransitionSnapshot } from '../domain/transition';

/**
 * 统一的页面推拉转场 —— 全 App 只有这一套动画。
 *
 *   forward（进入更深一层）：
 *     新页面从右侧滑入到 0；旧页面同时左移到 -PEEK（露出纵深）
 *   back（返回上一层）：
 *     旧页面向右滑出到 +SCREEN；上一页面从 -PEEK 归位到 0
 *
 * 位置数学全部由 `shared/domain/transition.ts` 提供（纯函数、有单元测试覆盖），
 * 这里只负责动画生命周期与两层布局。
 *
 * ⚠️ 重要实现约束（曾导致日历页整屏空白）：
 * 静止状态下当前页面**必须留在正常文档流里**（flex: 1），不能套一个
 * `position: absolute` 的容器。Android 上绝对定位的 Animated.View 在首次
 * 渲染时可能不被测量，其内部的 ScrollView 高度会塌成 0，页面除顶栏外一片空白；
 * 只有发生一次路由变化、重新布局后内容才出现。
 * 因此这里用 `active` 区分两种布局：
 *   - 静止（无动画）：单层铺满，正常流。
 *   - 动画中：切换为双层绝对定位，动画结束后立刻回到单层。
 */

export { TRANSITION_DURATION };

type Direction = 'forward' | 'back';

type Props = {
  /** 页面身份。变化时触发一次转场；相同则不动作。 */
  routeKey: string;
  direction: Direction;
  /** 转场时的屏幕宽度（用 useWindowDimensions 传入，以支持旋转/分屏）。 */
  screenWidth: number;
  children: React.ReactNode;
  /** 可选：覆盖容器样式。 */
  style?: StyleProp<ViewStyle>;
};

type Frame = TransitionSnapshot & { node: React.ReactNode };

export function PageTransition({ routeKey, direction, screenWidth, children, style }: Props) {
  // 上一次渲染的页面内容，作为转场时的"底板"。
  const [previous, setPrevious] = useState<Frame | null>(null);
  const [active, setActive] = useState(false);

  // 0 = 静止；1 = 转场开始位置。
  const progress = useRef(new Animated.Value(0)).current;
  const mounted = useRef(false);
  const lastKey = useRef(routeKey);
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  // 上一次「已提交」渲染的 key 与 children。两者必须同源：若在渲染期间用最新
  // children 更新它，转场时就会把新页面当成旧页面截图。
  const committed = useRef<Frame>({ key: routeKey, node: children });

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      progress.setValue(0);
      lastKey.current = routeKey;
      return;
    }
    if (lastKey.current === routeKey) return;

    // 记录即将被替换的页面，作为本次转场的底板。
    setPrevious(snapshotForTransition(committed.current, routeKey));
    lastKey.current = routeKey;
    setActive(true);

    animation.current?.stop();
    progress.setValue(1);
    const anim = Animated.timing(progress, {
      toValue: 0,
      duration: TRANSITION_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.current = anim;
    anim.start(({ finished }) => {
      // 动画结束后立刻释放双层布局，让当前页回到正常流。
      // 无论是否正常结束都要收尾，避免 stop() 后卡在 active 状态。
      if (finished) setPrevious(null);
      setActive(false);
    });

    return () => { anim.stop(); };
  }, [routeKey, progress]);

  // 提交之后才记录本次渲染的帧。必须声明在转场 effect 之后：
  // 路由变化那一次渲染，转场 effect 读到的仍是上一次提交的旧页面。
  useEffect(() => {
    committed.current = { key: routeKey, node: children };
  });

  // 中途被卸载时停止动画，避免回调在已卸载组件上 setState。
  useEffect(() => () => { animation.current?.stop(); }, []);

  const isBack = direction === 'back';
  const resting = transitionGeometry(direction, 0, screenWidth);
  const start = transitionGeometry(direction, 1, screenWidth);

  // 静止帧与开始帧之间是线性的，因此两帧插值等价于完整的几何函数。
  const currentTranslateX = useMemo(() => progress.interpolate({
    inputRange: [0, 1],
    outputRange: [resting.currentTranslateX, start.currentTranslateX],
  }), [progress, resting.currentTranslateX, start.currentTranslateX]);

  const previousTranslateX = useMemo(() => progress.interpolate({
    inputRange: [0, 1],
    outputRange: [resting.previousTranslateX, start.previousTranslateX],
  }), [progress, resting.previousTranslateX, start.previousTranslateX]);

  const previousDim = useMemo(() => progress.interpolate({
    inputRange: [0, 1],
    outputRange: [resting.previousDim, start.previousDim],
  }), [progress, resting.previousDim, start.previousDim]);

  // 静止：单层正常流（关键，见文件头注释）。
  if (!active) {
    return <View style={[styles.clip, style]}>
      <Animated.View style={[styles.staticLayer, { transform: [{ translateX: currentTranslateX }] }]}>
        {children}
      </Animated.View>
    </View>;
  }

  // 动画中：双层绝对定位。
  return <View style={[styles.clip, style]} pointerEvents="none">
    {previous && <Animated.View
      style={[styles.layer, { transform: [{ translateX: previousTranslateX }] }]}
    >
      {previous.node}
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { opacity: previousDim }]} />
    </Animated.View>}
    <Animated.View style={[styles.layer, styles.top, { transform: [{ translateX: currentTranslateX }] }]}>
      {children}
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  clip: { flex: 1, overflow: 'hidden' },
  /** 静止态：正常文档流，保证内部 ScrollView 能正确测量。 */
  staticLayer: { flex: 1 },
  /** 动画态：两层叠放。 */
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: themeTokens.paper },
  top: { backgroundColor: themeTokens.paper },
  dim: { backgroundColor: themeTokens.shadowBlack },
});
