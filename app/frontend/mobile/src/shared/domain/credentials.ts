/**
 * 凭证变更后的会话策略（纯函数，便于单元测试）。
 *
 * 服务端契约：更换手机号成功后、设置 / 修改个人密码成功后，会撤销该用户**全部**既有令牌
 * （包括当前设备）。这是有意选择，因此客户端不能继续用旧令牌静默请求，必须在成功回调内
 * 主动结束本地会话并回到登录页，避免用户停留在界面却所有请求都失败。
 */

export type CredentialChangeEvent = 'phone-change' | 'password-change';

export type CredentialChangeOutcome = { event: CredentialChangeEvent; succeeded: boolean };

/** 当前所有已支持的凭证变更都会导致全部令牌失效。 */
export function requiresReauthentication(event: CredentialChangeEvent): boolean {
  return event === 'phone-change' || event === 'password-change';
}

/** 只有"操作成功 + 该操作会撤销令牌"时才结束本地会话；失败时保留会话便于重试。 */
export function shouldEndSession(outcome: CredentialChangeOutcome): boolean {
  return outcome.succeeded && requiresReauthentication(outcome.event);
}

export type CredentialChangeNotice = { title: string; message: string };

/** 主动退出前展示的明确提示（登录页在本机，提示必须说明"需要重新登录"）。 */
export function credentialChangeNotice(event: CredentialChangeEvent): CredentialChangeNotice {
  if (event === 'phone-change') {
    return {
      title: '手机号已更新',
      message: '为保护账号安全，手机号变更后需要重新登录。请使用新手机号重新登录。',
    };
  }
  return {
    title: '密码已更新',
    message: '为保护账号安全，密码设置或修改后需要重新登录。',
  };
}
