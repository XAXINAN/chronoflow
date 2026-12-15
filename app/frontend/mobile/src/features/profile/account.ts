import { api } from '../../shared/services/api';

/**
 * 撤销服务端会话。
 *
 * 退出登录必须本地优先（见 AppContent.logout）：本函数失败不应阻止退出，
 * 因此它是 best-effort —— 网络错误会被吞掉并返回 false，由调用方决定是否提示。
 */
export async function revokeSession(token: string): Promise<boolean> {
  try {
    await api('/auth/logout', token, { method: 'POST', timeoutMs: 8_000 });
    return true;
  } catch {
    // 离线、超时或服务端已失效：服务端会话可能仍然存在，但本地必须退出。
    return false;
  }
}

export async function deleteAccount(token: string): Promise<void> {
  await api('/auth/account', token, { method: 'DELETE', timeoutMs: 30_000 });
}
