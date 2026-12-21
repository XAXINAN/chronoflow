import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../domain/errors';
import { RequestGate } from '../domain/requestGeneration';
import type { PageResponse } from '../models/api';

export type PageLoader<T> = (page: number, size: number) => Promise<PageResponse<T>>;

/**
 * 列表控制器的公共状态机：页码、加载、错误、重试与竞态守卫都在这里。
 * `load` 始终使用最新一次渲染的闭包（例如最新的搜索词），但只在
 * `page` 或 `queryKey` 变化时自动重新请求；搜索按钮可显式调用 `reload`。
 */
export function usePagedQuery<T>(load: PageLoader<T>, options: { pageSize: number; queryKey?: string | number }) {
  const { pageSize, queryKey = '' } = options;
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const gate = useRef(new RequestGate());
  const mounted = useRef(false);
  const loadRef = useRef(load);
  const pageRef = useRef(page);
  loadRef.current = load;
  pageRef.current = page;

  const reload = useCallback(async () => {
    const ticket = gate.current.begin();
    setLoading(true);
    setError('');
    try {
      const result = await loadRef.current(pageRef.current, pageSize);
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      if (!mounted.current || !gate.current.isCurrent(ticket)) return;
      setError(errorMessage(err, '加载失败'));
    } finally {
      if (mounted.current && gate.current.isCurrent(ticket)) setLoading(false);
    }
  }, [pageSize]);

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      gate.current.invalidate();
    };
  }, [page, queryKey, reload]);

  return { items, total, page, setPage, pageSize, loading, error, setError, reload };
}
