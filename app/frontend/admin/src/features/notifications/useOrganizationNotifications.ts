import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { RequestGate, appendUnique } from '../../shared/domain/requestGeneration';
import type { OrganizationNotification } from '../../shared/models/api';

/** 接口 limit 上限为 100；before 使用上一页最后一条 id 向前翻页。 */
const PAGE_SIZE = 100;

/**
 * 组织站内通知控制器。
 *
 * 通知由服务端按登录用户（user_id）写入，因此这里只按 `token` 隔离：
 * 账号切换时工作台会卸载，本 Hook 也会按 token 重置列表，避免显示上一账号的通知。
 * 部门切换不影响通知内容（通知不属于某个当前选中的部门）。
 */
export function useOrganizationNotifications({ token, onUnreadChange }: { token: string; onUnreadChange: (count: number) => void }) {
  const [items, setItems] = useState<OrganizationNotification[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const gate = useRef(new RequestGate());
  const mounted = useRef(true);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; gate.current.invalidate(); };
  }, []);

  const reload = useCallback(async () => {
    const ticket = gate.current.begin();
    setLoading(true);
    try {
      const page = await api.get<OrganizationNotification[]>(`/me/organization-notifications?limit=${PAGE_SIZE}`, token);
      if (!mounted.current || tokenRef.current !== token || !gate.current.isCurrent(ticket)) return;
      setItems(page);
      setHasMore(page.length === PAGE_SIZE);
      setError('');
    } catch (err) {
      if (!mounted.current || tokenRef.current !== token || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && tokenRef.current === token && gate.current.isCurrent(ticket)) setLoading(false);
    }
  }, [token]);

  async function loadMore() {
    if (!items.length || loading || loadingMore) return;
    const ticket = gate.current.begin();
    setLoadingMore(true);
    try {
      const before = items[items.length - 1].id;
      const page = await api.get<OrganizationNotification[]>(`/me/organization-notifications?before=${before}&limit=${PAGE_SIZE}`, token);
      if (!mounted.current || tokenRef.current !== token || !gate.current.isCurrent(ticket)) return;
      setItems(previous => appendUnique(previous, page, item => item.id));
      setHasMore(page.length === PAGE_SIZE);
      setError('');
    } catch (err) {
      if (!mounted.current || tokenRef.current !== token || !gate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && tokenRef.current === token && gate.current.isCurrent(ticket)) setLoadingMore(false);
    }
  }

  /** 标记单条已读；成功后本地更新，不重新拉取整页。 */
  async function markRead(item: OrganizationNotification) {
    if (item.readAt || busyId !== null) return;
    const currentToken = token;
    setBusyId(item.id); setError('');
    try {
      await api.post(`/me/organization-notifications/${item.id}/read`, undefined, currentToken);
      if (!mounted.current || tokenRef.current !== currentToken) return;
      setItems(previous => previous.map(row => row.id === item.id ? { ...row, readAt: row.readAt ?? new Date().toISOString() } : row));
    } catch (err) {
      if (mounted.current && tokenRef.current === currentToken) setError(err instanceof Error ? err.message : '标记已读失败');
    } finally {
      if (mounted.current && tokenRef.current === currentToken) setBusyId(null);
    }
  }

  // token 变化（账号切换）时清空上一账号的通知，再按新 token 重新加载。
  useEffect(() => {
    setItems([]); setHasMore(false); setError(''); setBusyId(null);
    void reload();
  }, [reload]);

  // 接口没有单独的未读计数；badge 只统计已加载页（最多若干页）中的未读，
  // 因此翻页后可能增加，属于当前可见数据的准确值。
  const unreadCount = items.filter(item => !item.readAt).length;
  useEffect(() => { onUnreadChange(unreadCount); }, [onUnreadChange, unreadCount]);

  return { items, hasMore, loading, loadingMore, error, setError, busyId, unreadCount, reload, loadMore, markRead };
}
