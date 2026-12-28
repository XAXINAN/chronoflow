import { useEffect, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { AppState } from 'react-native';
import { useAppDialog } from '../shared/components/AppDialog';
import { api, ApiError, setUnauthorizedHandler } from '../shared/services/api';
import { getSessionToken, removeSessionToken } from '../shared/services/sessionStorage';
import { clearPersistedSession } from '../shared/services/sessionCleanup';
import { acceptPrivacyConsentOnServer, flushPendingConsent } from '../features/auth/consent';
import { credentialChangeNotice, shouldEndSession } from '../shared/domain/credentials';
import type { CredentialChangeEvent } from '../shared/domain/credentials';
import { LEGAL_POLICY_VERSION } from '../features/auth/legalPages';
import { useLoginController } from '../features/auth/useLoginController';
import {
  clearAgeAndChildConsent,
  clearConsentStorage,
  clearMapConsentStorage,
  readStoredConsent,
  removeAgeConfirmation,
  storeAgeConfirmation,
  storePolicyAcceptance,
} from '../features/auth/consentStorage';
import { deleteAccount, revokeSession } from '../features/profile/account';
import type { LegalPage } from '../features/auth/legalPages';
import { clearSystemCalendarEvents } from '../features/calendar/systemCalendar';
import { clearWidgetData } from '../features/widget/publishWidget';
import { clearSharedImage } from '../features/share/sharedImage';
import type { TaskBarShutdown } from '../features/taskbar/useTaskBar';

type Options = {
  token: string | null;
  setToken: (value: string | null) => void;
  currentToken: RefObject<string | null>;
  sessionGeneration: RefObject<number>;
  load: (token: string) => Promise<void>;
  clear: () => void;
  mapConsent: { withdraw: () => unknown };
  taskBarShutdownRef: RefObject<TaskBarShutdown>;
  groupPushUnregisterRef: RefObject<() => Promise<void>>;
  resetNavigationRef: RefObject<() => void>;
  onSessionCleared: (skipRestore: boolean) => void;
  skipSessionRestore: boolean;
};

/**
 * 登录态、隐私同意、会话恢复与退出清理。数据加载/导航通过 ref 注入，
 * 避免本 hook 依赖具体 controller 或页面装配顺序。
 */
export function useAppSession({
  token, setToken, currentToken, sessionGeneration, load, clear, mapConsent,
  taskBarShutdownRef, groupPushUnregisterRef, resetNavigationRef, onSessionCleared, skipSessionRestore,
}: Options) {
  const Alert = useAppDialog();
  const [booting, setBooting] = useState(true);
  const [permissionsBusy, setPermissionsBusy] = useState(false);
  const permissionsRequesting = useRef(false);
  const [loadError, setLoadError] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [consentDeclined, setConsentDeclined] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPage | null>(null);

  const login = useLoginController({
    setToken, setLoadError, policyAccepted, ageConfirmed, setConsentDeclined,
    load, legalPolicyVersion: LEGAL_POLICY_VERSION, sessionGeneration,
  });
  const { setPhone, setCode, setError, setCodeMessage, setCodeCooldown } = login;

  async function clearLocalSession(clearConsent = false) {
    // 必须在 setToken(null) 之前启动：shutdown 需要旧 token 提交悬浮条上的离线勾选。
    const taskBarShutdown = taskBarShutdownRef.current({ preservePreferences: !clearConsent }).catch(() => undefined);
    const groupPushUnregister = groupPushUnregisterRef.current().catch(() => undefined);
    sessionGeneration.current++;
    setBooting(true);
    setToken(null);
    clear();
    resetNavigationRef.current();
    // 撤回 / 退出时同时收回地图同意，下次进入重新说明。
    void mapConsent.withdraw();
    const result = await clearPersistedSession(removeSessionToken, async () => {
      await Promise.allSettled([taskBarShutdown, groupPushUnregister]);
      await clearMapConsentStorage();
      if (clearConsent) await clearConsentStorage();
      // 跨账号边界：清空组件快照/待同步、系统日历专用日历与待处理分享。
      await Promise.allSettled([clearWidgetData(), clearSharedImage(), clearSystemCalendarEvents()]);
    });
    setPhone(''); setCode(''); setError(''); setCodeMessage(''); setCodeCooldown(0);
    if (clearConsent) {
      setPolicyAccepted(false);
      setAgeConfirmed(false);
      setConsentDeclined(false);
    }
    setLoadError(false);
    // If persistent token removal failed, never restore that token in this app process.
    onSessionCleared(!result.tokenCleared);
    return result;
  }

  async function toggleAgeConfirmation() {
    const nextValue = !ageConfirmed;
    setAgeConfirmed(nextValue);
    if (nextValue) await storeAgeConfirmation();
    else {
      try {
        await removeAgeConfirmation();
      } catch {
        setAgeConfirmed(true);
        Alert.alert('无法更新年龄确认', '本地存储不可用，请检查设备后重试。');
        return;
      }
      const result = await clearLocalSession();
      if (!result.tokenCleared || !result.preferencesCleared) {
        Alert.alert('本地清理未完成', '当前界面已退出，但部分本地数据未能清除，请检查设备存储。');
      }
    }
  }

  /**
   * 凭证变更（更换手机号 / 设置或修改个人密码）成功后，服务端已撤销该用户全部令牌（含本机）。
   * 在成功回调内主动清理本地会话并回到登录页，而不是等后续请求 401 再兜底退出。
   */
  async function handleCredentialChange(event: CredentialChangeEvent) {
    if (!shouldEndSession({ event, succeeded: true })) return;
    const notice = credentialChangeNotice(event);
    try {
      const result = await clearLocalSession();
      Alert.alert(notice.title, [
        notice.message,
        !result.tokenCleared || !result.preferencesCleared ? '部分本地数据未能清除，请检查设备存储。' : '',
      ].filter(Boolean).join('\n'));
    } catch {
      Alert.alert(notice.title, `${notice.message}\n本地数据清理未完成，请检查设备存储。`);
    }
  }

  // 退出登录必须本地优先：先清本地会话，再尽力撤销服务端会话。
  async function logout() {
    if (!token) return;
    const previousToken = token;
    const result = await clearLocalSession();
    const revoked = await revokeSession(previousToken);
    if (!result.tokenCleared || !result.preferencesCleared || !revoked) {
      Alert.alert('退出未完全完成', [
        !result.tokenCleared || !result.preferencesCleared ? '当前界面已退出，但部分本地数据未能清除，请检查设备存储。' : '',
        !revoked ? '服务端会话可能在令牌到期前仍有效。' : '',
      ].filter(Boolean).join('\n'));
    }
  }

  async function withdrawPrivacyConsent() {
    if (!token) return;
    try {
      await deleteAccount(token);
      const result = await clearLocalSession(true);
      Alert.alert('已撤回并注销', result.tokenCleared && result.preferencesCleared
        ? '账号已注销，关联账号数据已删除；依法需要保留的信息除外。'
        : '账号已注销，但部分本地数据未能清除，请检查设备存储。');
    } catch (err) {
      Alert.alert('撤回失败', err instanceof Error ? err.message : '请稍后重试');
    }
  }

  function declinePrivacyConsent() {
    if (permissionsRequesting.current) return;
    setConsentDeclined(true);
  }

  async function acceptPrivacyConsent() {
    if (permissionsRequesting.current) return;
    permissionsRequesting.current = true;
    setPermissionsBusy(true);
    try {
      setConsentDeclined(false);
      await storePolicyAcceptance();
      setPolicyAccepted(true);
      const savedToken = skipSessionRestore ? null : await getSessionToken();
      if (savedToken && ageConfirmed) {
        setToken(savedToken);
        // 已登录用户重新同意新政策：本地立即生效，同时把同意版本提交给服务端。
        void acceptPrivacyConsentOnServer(savedToken, LEGAL_POLICY_VERSION);
        try {
          await load(savedToken);
        } catch (error) {
          if (error instanceof ApiError && error.isUnauthorized) {
            await clearLocalSession();
          } else setLoadError(true);
        }
      }
    } finally {
      permissionsRequesting.current = false;
      setPermissionsBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    const generation = sessionGeneration.current;
    const current = () => active && generation === sessionGeneration.current;
    Promise.all([
      skipSessionRestore ? Promise.resolve(null) : getSessionToken(),
      readStoredConsent(),
    ]).then(async ([savedToken, storedConsent]) => {
      if (!current()) return;
      const ageConfirmedBefore = storedConsent.ageConfirmed;
      const policyAcceptedBefore = storedConsent.policyAccepted;
      setAgeConfirmed(ageConfirmedBefore);
      setPolicyAccepted(Boolean(policyAcceptedBefore));
      if (ageConfirmedBefore && policyAcceptedBefore && savedToken) {
        setToken(savedToken);
        // 上次同意若未同步到服务端（网络失败 / 端点暂未上线），启动时补一次。
        void flushPendingConsent(savedToken, LEGAL_POLICY_VERSION);
        try {
          await load(savedToken);
        } catch (error) {
          if (!current() || currentToken.current !== savedToken) return;
          if (error instanceof ApiError && error.isUnauthorized) {
            await clearLocalSession();
          } else setLoadError(true);
        }
      } else if (!ageConfirmedBefore) {
        await removeSessionToken();
        if (current()) await clearAgeAndChildConsent();
      }
    }).catch(() => {
      if (current()) Alert.alert('本地数据不可用', '无法读取本地登录或授权信息，请检查设备存储后重试。');
    }).finally(() => {
      if (current()) setBooting(false);
    });
    return () => { active = false; };
  }, [load, skipSessionRestore]);

  // 已有会话期间，重试未同步的隐私同意记录（网络恢复 / 多设备登录后）。
  useEffect(() => {
    if (!token) return;
    const flush = () => { void flushPendingConsent(token, LEGAL_POLICY_VERSION); };
    flush();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') flush(); });
    return () => subscription.remove();
  }, [token]);

  // 前台空闲时也定期验证会话；后台不轮询，重新进入前台立即检查。
  useEffect(() => {
    if (!token) return;
    let inFlight = false;
    const check = () => {
      if (inFlight || AppState.currentState !== 'active') return;
      inFlight = true;
      void api('/auth/me', token).catch(() => {}).finally(() => { inFlight = false; });
    };
    const timer = setInterval(check, 60_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [token]);

  // 会话中途失效或账号停用时统一回到登录页，避免每屏各自报“请求失败”而无法恢复。
  useEffect(() => {
    setUnauthorizedHandler((rejectedToken, code) => {
      if (currentToken.current !== rejectedToken) return;
      currentToken.current = null;
      void clearLocalSession().then(result => {
        Alert.alert('登录已失效', result.tokenCleared && result.preferencesCleared
          ? (code === 'session_invalid' ? '账号已在其他设备登录，或账号安全信息已变更，请重新登录。' : '为保护账号安全，请重新登录。')
          : '当前界面已退出，但本地存储清理未完成；请检查设备存储。');
      });
    });
    return () => setUnauthorizedHandler(null);
    // Alert 与 resetNavigationRef 均为稳定引用；只在挂载时注册一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    booting, permissionsBusy, loadError, setLoadError, policyAccepted, consentDeclined,
    ageConfirmed, setAgeConfirmed, legalPage, setLegalPage,
    ...login, clearLocalSession, toggleAgeConfirmation, handleCredentialChange, logout,
    withdrawPrivacyConsent, declinePrivacyConsent, acceptPrivacyConsent,
  };
}
