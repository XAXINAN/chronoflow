/**
 * 页面转场的纯几何计算 —— 不含 React / Animated，可直接单元测试。
 *
 * 约定（与 PageTransition 一致）：
 *   progress = 1 表示转场开始时的位置，progress = 0 表示静止位置。
 *   转场动画总是从 1 播到 0。
 *
 * 静止位置（progress = 0）必须满足：当前页面 translateX = 0。
 * 历史上 forward 的插值把静止位置算成了屏宽，静态层会把整页推出屏幕。
 */

export type TransitionDirection = 'forward' | 'back';

export const TRANSITION_DURATION = 280;
/** 底板页横移距离占屏宽的比例（约 1/3，制造前后层级感）。 */
export const TRANSITION_PEEK_RATIO = 1 / 3;

export type TransitionGeometry = {
  /** 当前页面（children）的水平位移。 */
  currentTranslateX: number;
  /** 底板页（上一次渲染的快照）的水平位移。 */
  previousTranslateX: number;
  /** 底板页遮罩透明度。 */
  previousDim: number;
};

const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/**
 * 由方向、进度和屏宽计算两层的位置。
 *
 * forward：新页面从右侧滑入（+width → 0），旧页面从 0 左移到 -peek 并逐渐压暗。
 * back：旧页面（更深一层）向右滑出（0 → +width），目标页面从 -peek 归位到 0。
 */
export function transitionGeometry(direction: TransitionDirection, progress: number, screenWidth: number): TransitionGeometry {
  const width = Number.isFinite(screenWidth) ? Math.max(0, screenWidth) : 0;
  const p = clamp01(progress);
  const peek = width * TRANSITION_PEEK_RATIO;
  if (direction === 'back') {
    return {
      // `+ 0` 把 -0 归一化为 0：Animated 的插值输出不应当出现负零。
      currentTranslateX: -peek * p + 0,
      previousTranslateX: width * (1 - p) + 0,
      previousDim: 0.06 * (1 - p),
    };
  }
  return {
    currentTranslateX: width * p + 0,
    previousTranslateX: -peek * (1 - p) + 0,
    previousDim: 0.06 * p,
  };
}

/** 静止时的当前页位置，必须为 0；单独导出便于测试与阅读。 */
export function restingTranslateX(direction: TransitionDirection, screenWidth: number): number {
  return transitionGeometry(direction, 0, screenWidth).currentTranslateX;
}

export type TransitionSnapshot = { key: string; node: unknown };

/**
 * 决定本次转场要用哪一帧作为底板。
 *
 * committed 必须是**上一次提交**渲染的内容（key 与 node 来自同一次渲染）。
 * 若 committed.key 已经等于新 key，说明快照被新页面污染，此时宁可不做快照（返回 null），
 * 也不能把新页面当成旧页面播放。
 */
export function snapshotForTransition<T extends TransitionSnapshot>(committed: T, nextKey: string): T | null {
  return committed.key === nextKey ? null : committed;
}
