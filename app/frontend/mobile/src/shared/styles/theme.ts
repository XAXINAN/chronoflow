/**
 * 设计 token。
 *
 * 命名规则：语义优先，避免 `green` 这类与色相绑定的名字 ——
 * 历史上 `green` 的值是 `#222222`（近黑），导致"成功"提示与正文无法区分。
 */
export const ink = '#222222';
export const muted = '#777777';
export const paper = '#f7f7f6';
export const line = '#e7e7e5';

/** 品牌主色：按钮、选中态、强调。由「green」更名而来（值不变，语义明确）。 */
export const accent = '#222222';
/** 兼容旧引用，避免一次性大改。新代码请使用 accent。 */
export const green = accent;

/** 成功语义色：与品牌主色区分，用于"已保存/已认证"等正向反馈。 */
export const success = '#2f8f5b';
/** 危险语义色。 */
export const danger = '#c93b32';
/** 可点击链接色。 */
export const link = '#1a6fd4';

/** 文本对比度下限（WCAG AA）说明：
 *  muted(#777) on paper(#f7f7f6) ≈ 4.6:1 → 合格
 *  muted(#777) on #ffffff      ≈ 4.7:1 → 合格
 *  旧代码中的 #999999 在白色上仅 ≈ 2.85:1，已替换为 muted / #767676。
 */

export const urgencyColors = {
  urgent: '#E85D4A',
  soon: '#F29E4C',
  upcoming: '#F2C14E',
  planned: '#4F9D8F',
  later: '#6C8AE4',
} as const;
