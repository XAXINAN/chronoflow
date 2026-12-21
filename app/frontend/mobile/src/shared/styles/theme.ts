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

/** 顶部/正文最深文字色。 */
export const inkStrong = '#242424';
/** 次要图标色。 */
export const iconMuted = '#6b6b6b';
/** 卡片与弹层表面色。 */
export const surface = '#ffffff';

// 补充的语义/中性色 token（由样式拆分时集中收纳）。
export const shadowBlack = '#000000';
export const overlaySoft = '#0005';
export const overlayMedium = '#0006';
export const inkDeep = '#111111';
export const textOlive = '#626a63';
export const borderMuted = '#dfe4df';
export const textDeepMuted = '#525a53';
export const surfaceMuted = '#f4f4f4';
export const surfaceAlt = '#f0f0f0';
export const dangerDark = '#b53e38';
export const textDisabled = '#a1a7a1';
export const borderDisabled = '#c8cec8';
export const textSecondary = '#737a74';
export const textTertiary = '#9aa39d';
export const textTertiaryAlt = '#808780';
export const surfaceGreenTint = '#f0f2ef';
export const textSecondaryStrong = '#59625b';
export const textSecondaryAlt = '#68716a';
export const successDark = '#315b4b';
export const surfaceGreenTintAlt = '#f1f2ef';
export const textSecondaryDeep = '#555d57';
export const dangerSoft = '#fff0ee';
export const dangerText = '#b64c45';
export const dangerDeep = '#bd5148';
export const surfaceAlt2 = '#f1f1f1';
export const textSubtle = '#9aa09b';
export const surfaceSoft = '#eeeeee';
export const borderDisabledSoft = '#c8ccc9';
export const textDisabledSoft = '#b0b6b1';
export const borderFaint = '#c9c9c9';
export const textDarkMuted = '#555555';
export const textLabelMuted = '#777777';
export const textTertiarySoft = '#90968f';
export const surfaceAltSoft = '#f2f2f2';
export const textDisabledLight = '#b0b0b0';
export const dangerBorder = '#f0ddda';
export const successSoft = '#e1f1eb';
export const borderHairline = '#ededed';
export const borderSubdue = '#c4c4c4';
export const textFaint = '#aaaaaa';
export const borderDisabledStrong = '#d1d1d1';
export const borderDisabledAlt = '#d8d8d8';
export const textSecondaryMid = '#666666';
export const borderMutedStrong = '#c8c8c8';
export const info = '#1684ff';
export const surfaceDisabled = '#ececec';

// 其余组件使用的语义/中性色 token。
export const dangerBright = '#d43838';
export const textOliveMuted = '#6f7773';
export const textTertiaryMid = '#8a918c';
export const textGray888 = '#888888';
export const borderSoftGreen = '#d9dcd6';
export const textMutedGreen = '#9eaaa0';
export const borderMutedGreen = '#b6bdb8';
export const surfaceGreenTintSoft = '#f2f5f3';
export const borderGreenTint = '#e4e9e6';
export const inkSoft = '#333333';
export const inkGreenDark = '#1f2421';
export const inkGreenDeep = '#20211e';
export const surfaceGreenTint2 = '#eff1ed';
export const textTertiaryMuted = '#989d97';
export const textTertiaryGray = '#808080';
export const textOliveDeep = '#5f665f';
export const borderSoftAlt = '#e8e8e8';
export const borderSoftAlt2 = '#e9e9e9';
export const textMutedSoft = '#999999';
export const textSecondarySoft = '#737373';
export const surfaceMutedAlt = '#f5f5f5';
export const surfaceMutedAlt2 = '#f3f3f3';
export const surfaceAltSoft2 = '#f2f2f1';
export const textTertiaryGray2 = '#8a8a8a';
export const surfaceGreenTint3 = '#eef1ee';
export const surfaceMutedAlt3 = '#f7f7f7';
export const textDarkMutedAlt = '#444444';
export const borderSoftAlt3 = '#dddddd';
export const borderSoftAlt4 = '#e6e6e6';
export const inkSoft2 = '#282828';
export const textOliveDeep2 = '#5f6a64';
export const borderGreenTint2 = '#e3e7e4';
export const borderGreenTint3 = '#e5e9e6';
export const warningText = '#9a5b20';
export const warningSoft = '#fff5e8';
export const surfaceGreenTint4 = '#f0f1ed';
export const surfacePaperAlt = '#fafaf8';
export const surfaceGreenTint5 = '#eef2ed';
export const dangerMuted = '#a44338';
export const dangerBright2 = '#f5222d';
export const textSecondaryGray = '#858585';

// JSX 中一次性使用的颜色也集中到 token。
export const textPlaceholder = '#a0a5a0';
export const textPlaceholderAlt = '#929292';
export const avatarIcon = '#b9c0ba';
export const borderPicker = '#d0d0ce';
export const textTertiaryGray3 = '#a5a5a5';
export const overlayFaint = '#0002';
