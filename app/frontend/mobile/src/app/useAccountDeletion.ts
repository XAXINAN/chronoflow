import { useState } from 'react';
import { useAppDialog } from '../shared/components/AppDialog';
import { deleteAccount } from '../features/profile/account';
import { removeAgeConfirmation } from '../features/auth/consentStorage';

type Options = {
  token: string | null;
  clearLocalSession: () => Promise<{ tokenCleared: boolean; preferencesCleared: boolean }>;
  setAgeConfirmed: (value: boolean) => void;
};

/** 账号注销确认与本地清理。 */
export function useAccountDeletion({ token, clearLocalSession, setAgeConfirmed }: Options) {
  const Alert = useAppDialog();
  const [deletePromptVisible, setDeletePromptVisible] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  function requestAccountDeletion() {
    setDeletePromptVisible(true);
  }

  async function confirmAccountDeletion() {
    if (!token || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteAccount(token);
      const result = await clearLocalSession();
      let ageCleared = true;
      try { await removeAgeConfirmation(); } catch { ageCleared = false; }
      setAgeConfirmed(false);
      setDeletePromptVisible(false);
      Alert.alert('账号已注销', result.tokenCleared && result.preferencesCleared && ageCleared
        ? '账号已注销；依法需要保留的信息除外。'
        : '账号已注销，但部分本地数据未能清除，请检查设备存储。');
    } catch (err) {
      Alert.alert('注销失败', err instanceof Error ? err.message : '请稍后重试');
    } finally {
      setDeleteBusy(false);
    }
  }

  return { deletePromptVisible, deleteBusy, requestAccountDeletion, setDeletePromptVisible, confirmAccountDeletion };
}
