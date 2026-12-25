import { useCallback, useRef, useState } from 'react';
import { useAppDialog } from '../shared/components/AppDialog';

type RefreshListsDeps = {
  token: string | null;
  userDataFetching: boolean;
  load: (token: string) => Promise<void>;
};

/**
 * 下拉刷新的唯一出口：并发去重 + 失败提示。AppContent 只把它传给各页面，
 * 不自己维护刷新中的状态与错误提示。
 */
export function useRefreshLists({ token, userDataFetching, load }: RefreshListsDeps) {
  const Alert = useAppDialog();
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const pullInFlight = useRef(false);

  const refreshLists = useCallback(async (_scope: 'personal' | 'calendar') => {
    if (!token || pullInFlight.current || userDataFetching) return;
    pullInFlight.current = true;
    setPullRefreshing(true);
    try {
      await load(token);
    } catch {
      Alert.alert('刷新失败', '请检查网络后重试');
    } finally {
      pullInFlight.current = false;
      setPullRefreshing(false);
    }
  }, [Alert, token, userDataFetching, load]);

  return { pullRefreshing, refreshLists };
}
