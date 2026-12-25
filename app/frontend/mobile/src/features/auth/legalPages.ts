export type LegalPage = 'privacy' | 'terms' | 'childPrivacy' | 'filing';

// 首次授权流程变更后，请用户重新确认隐私说明。
export const LEGAL_POLICY_VERSION = '1.1';
export const PRIVACY_POLICY_URL = 'https://chronocloud.top/privacy.html';
export const USER_TERMS_URL = 'https://chronocloud.top/terms.html';
export const CHILD_PRIVACY_URL = 'https://chronocloud.top/children.html';
export const MIIT_QUERY_URL = 'https://beian.miit.gov.cn/';

export const LEGAL_PAGE_URLS: Record<LegalPage, string> = {
  privacy: PRIVACY_POLICY_URL,
  terms: USER_TERMS_URL,
  childPrivacy: CHILD_PRIVACY_URL,
  filing: MIIT_QUERY_URL,
};
export const LEGAL_PAGE_TITLES: Record<LegalPage, string> = {
  privacy: '隐私政策',
  terms: '用户协议',
  childPrivacy: '儿童隐私保护规则',
  filing: '工信部备案查询',
};
