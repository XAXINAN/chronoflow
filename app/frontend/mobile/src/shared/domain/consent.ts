/**
 * 隐私政策同意的待同步状态（纯函数，便于单元测试）。
 *
 * 本地同意与服务器记录必须最终一致：升级条款后重新同意时，本地立即生效，
 * 同时向服务端提交一次带身份认证的同意更新。网络失败时把"待提交版本"持久化，
 * 之后在启动、回到前台时重试，而不是只改本地。
 */

export const PENDING_CONSENT_KEY = 'chronoflow-pending-consent-v1';

export type PendingConsent = { version: string; requestedAt: string };

export function parsePendingConsent(raw: string | null | undefined): PendingConsent | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as { version?: unknown; requestedAt?: unknown };
    if (typeof record.version !== 'string' || !record.version.trim()) return null;
    return {
      version: record.version,
      requestedAt: typeof record.requestedAt === 'string' ? record.requestedAt : '',
    };
  } catch {
    return null;
  }
}

/**
 * 只有待提交版本等于当前应用版本时才提交。
 * 避免旧客户端把服务器上更新的同意版本降级回旧值（多设备场景）。
 */
export function shouldSubmitConsent(pending: PendingConsent | null, currentVersion: string): boolean {
  return !!pending && !!currentVersion && pending.version === currentVersion;
}

export type ConsentPayload = { legal_policy_version: string; age_confirmed: true; accepted_at: string };

export function consentPayload(version: string, acceptedAt: string): ConsentPayload {
  return { legal_policy_version: version, age_confirmed: true, accepted_at: acceptedAt };
}

export type ConsentSyncDeps = {
  submit: () => Promise<void>;
  enqueue: () => Promise<void>;
  clear: () => Promise<void>;
};

/**
 * 立即提交一次同意；成功则清掉待提交记录，失败则持久化待提交版本（供之后重试）。
 * 提交 / 入队 / 清除都是注入的副作用，这里只保留「失败入队、成功清队」的编排。
 */
export async function syncConsentNow({ submit, enqueue, clear }: ConsentSyncDeps): Promise<boolean> {
  try {
    await submit();
    await clear().catch(() => {});
    return true;
  } catch {
    await enqueue().catch(() => {});
    return false;
  }
}

/**
 * 有可提交记录（且版本等于当前版本）时重试一次提交；成功清队。无待提交记录视为成功。
 */
export async function retryPendingConsent(
  pending: PendingConsent | null,
  currentVersion: string,
  deps: Omit<ConsentSyncDeps, 'enqueue'>,
): Promise<boolean> {
  if (!shouldSubmitConsent(pending, currentVersion)) return true;
  try {
    await deps.submit();
    await deps.clear().catch(() => {});
    return true;
  } catch {
    return false;
  }
}
