/**
 * 设计 token。
 *
 * 命名规则：语义优先，避免 `green` 这类与色相绑定的名字 ——
 * 成功状态与品牌操作色使用不同的语义色。
 */
export const ink = '#222222';
export const muted = '#707070';
export const paper = '#f6f6f6';
export const line = '#e5e5e5';

/** 品牌主色：按钮、选中态、强调。用于主要操作与选中态。 */
export const accent = '#222222';

/** 成功语义色：与品牌主色区分，用于"已保存/已认证"等正向反馈。 */
export const success = '#2f8f5b';
/** 危险语义色。 */
export const danger = '#c93b32';
/** 可点击链接色。 */
export const link = '#1a6fd4';

/** 文本对比度下限（WCAG AA）说明：
 *  muted 与浅色背景保持可读对比度
 *  重要操作使用更深的主文字色
 *  旧代码中的 #999999 在白色上仅 ≈ 2.85:1，已替换为 muted / #767676。
 */

export const urgencyColors = {
  urgent: '#E85D4A',
  soon: '#F29E4C',
  upcoming: '#F2C14E',
  planned: '#4F9D8F',
  later: '#6C8AE4',
} as const;
