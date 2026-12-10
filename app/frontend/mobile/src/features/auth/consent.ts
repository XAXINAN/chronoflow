import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../shared/services/api';
import {
  PENDING_CONSENT_KEY,
  consentPayload,
  parsePendingConsent,
  shouldSubmitConsent,
} from '../../shared/domain/consent';

/**
 * 已登录用户重新同意新版本隐私政策后，把同意记录同步到服务端。
 *
 * 后端契约（需要 Java 侧提供，当前仓库尚未实现，见修复报告）：
 *   POST /auth/consent        （需要 Bearer 身份认证）
 *   body: { legal_policy_version: string(1..32), age_confirmed: true, accepted_at: ISO8601 }
 *   200: { legal_policy_version: string, accepted_at: ISO8601 } 或 204
 *   服务端应使用与登录相同的用户行（AuthMapper.updateConsent）更新
 *   users.legal_policy_version / legal_policy_accepted_at / age_confirmed_at，
 *   且不得把既有版本降级为更旧的版本。
 *
 * 在端点上线前，调用会失败并被记录为待重试，不影响本地同意与正常使用。
 */
export async function submitPrivacyConsent(token: string, version: string): Promise<void> {
  await api('/auth/consent', token, {
    method: 'POST',
    body: JSON.stringify(consentPayload(version, new Date().toISOString())),
  });
}

export async function queueConsentUpdate(version: string): Promise<void> {
  await AsyncStorage.setItem(PENDING_CONSENT_KEY, JSON.stringify({ version, requestedAt: new Date().toISOString() }));
}

export async function clearQueuedConsent(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_CONSENT_KEY);
}

/**
 * 立即尝试提交；失败时持久化待提交版本，返回是否成功。
 * 不向用户抛错：隐私同意在本地已经生效，服务端同步是后台补偿。
 */
export async function acceptPrivacyConsentOnServer(token: string, version: string): Promise<boolean> {
  try {
    await submitPrivacyConsent(token, version);
    await clearQueuedConsent().catch(() => {});
    return true;
  } catch {
    await queueConsentUpdate(version).catch(() => {});
    return false;
  }
}

/** 启动 / 回到前台时重试待提交的同意记录；没有待提交记录时立即返回 true。 */
export async function flushPendingConsent(token: string, version: string): Promise<boolean> {
  const pending = parsePendingConsent(await AsyncStorage.getItem(PENDING_CONSENT_KEY).catch(() => null));
  if (!shouldSubmitConsent(pending, version)) return true;
  try {
    await submitPrivacyConsent(token, version);
    await clearQueuedConsent().catch(() => {});
    return true;
  } catch {
    return false;
  }
}
