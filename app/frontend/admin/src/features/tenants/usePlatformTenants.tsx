import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { useConfirmDialog } from '../../shared/components/confirm';
import { pageQuery, readPage } from '../../shared/domain/pagination';
import { RequestGate } from '../../shared/domain/requestGeneration';
import type { PlatformTenant, PlatformTenantDetail } from '../../shared/models/api';

/** 租户列表分页大小；后端默认 50，上限 200。 */
const PAGE_SIZE = 50;

export function usePlatformTenants() {
  const [items, setItems] = useState<PlatformTenant[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const { confirm, confirmNode } = useConfirmDialog();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState('');
  const [detail, setDetail] = useState<PlatformTenantDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  // 列表与详情各自代次：连续翻页/搜索或点开不同租户时只接受最后一次响应；
  // detailId 记录当前打开的是哪个租户，刷新详情不会把已关闭的弹窗重新打开。
  const listGate = useRef(new RequestGate());
  const detailGate = useRef(new RequestGate());
  const detailId = useRef<number | null>(null);
  const mounted = useRef(true);
  // reload 可能由翻页、搜索或操作后刷新触发，读取最新请求参数，避免闭包过期。
  const listScope = useRef({ page, submittedQuery });
  listScope.current = { page, submittedQuery };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      listGate.current.invalidate();
      detailGate.current.invalidate();
    };
  }, []);

  async function reload() {
    const ticket = listGate.current.begin();
    const { page: currentPage, submittedQuery: term } = listScope.current;
    setLoading(true);
    try {
      const payload = await api.get<unknown>(`/platform/tenants?${pageQuery(currentPage, PAGE_SIZE, { q: term })}`);
      if (!mounted.current || !listGate.current.isCurrent(ticket)) return;
      const result = readPage<PlatformTenant>(payload);
      setItems(result.items); setTotal(result.total); setError('');
    } catch (err) {
      if (!mounted.current || !listGate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && listGate.current.isCurrent(ticket)) setLoading(false);
    }
  }
  useEffect(() => { void reload(); }, [page, submittedQuery]);

  // 总数变小（例如搜索命中更少）时把页码收敛到有效范围。
  useEffect(() => {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > pages) setPage(pages);
  }, [page, total]);

  function submitSearch() {
    const next = query.trim();
    if (next === submittedQuery) {
      if (page === 1) void reload();
      else setPage(1);
      return;
    }
    setSubmittedQuery(next);
    setPage(1);
  }

  async function create() {
    if (creating.trim().length < 2) { setError('租户名称至少 2 个字符'); return; }
    setBusy(true); setError('');
    try {
      await api.post('/platform/tenants', { name: creating.trim() });
      setCreating('');
      // 列表按 id 倒序，新租户出现在第一页；当前不在第一页时切回第一页。
      if (page === 1) await reload();
      else setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '开通失败');
    } finally {
      setBusy(false);
    }
  }

  async function open(tenant: PlatformTenant) {
    const ticket = detailGate.current.begin();
    // 先关闭上一个租户弹窗，避免新租户加载失败时用户继续在旧租户上下文操作。
    detailId.current = null;
    setDetail(null);
    setOpening(true); setError('');
    try {
      const next = await api.get<PlatformTenantDetail>(`/platform/tenants/${tenant.id}`);
      if (!mounted.current || !detailGate.current.isCurrent(ticket)) return;
      detailId.current = next.id;
      setDetail(next);
    } catch (err) {
      if (!mounted.current || !detailGate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && detailGate.current.isCurrent(ticket)) setOpening(false);
    }
  }

  function closeDetail() {
    detailGate.current.invalidate();
    detailId.current = null;
    setDetail(null);
  }

  async function reloadDetail() {
    const id = detailId.current;
    if (id === null) return;
    const ticket = detailGate.current.begin();
    try {
      const next = await api.get<PlatformTenantDetail>(`/platform/tenants/${id}`);
      if (!mounted.current || !detailGate.current.isCurrent(ticket) || detailId.current !== id) return;
      setDetail(next);
    } catch (err) {
      if (!mounted.current || !detailGate.current.isCurrent(ticket) || detailId.current !== id) return;
      setError(err instanceof Error ? err.message : '加载失败');
    }
  }

  async function setStatus(tenant: PlatformTenant, disabled: boolean) {
    const answer = await confirm({
      title: `${disabled ? '停用' : '恢复'}租户「${tenant.name}」？`,
      body: disabled
        ? <p>停用后该组织下的成员将无法继续使用组织功能。此操作会写入审计。</p>
        : <p>恢复后该组织下的成员可继续使用组织功能。此操作会写入审计。</p>,
      requireReason: true,
      reasonLabel: `${disabled ? '停用' : '恢复'}原因（必填，将写入审计）`,
      confirmText: disabled ? '确认停用' : '确认恢复',
      danger: disabled,
    });
    if (!answer?.reason) return;
    const reason = answer.reason;
    if (!reason || reason.trim().length < 2) { setError('请填写原因（至少 2 个字符）'); return; }
    setBusy(true); setError('');
    try {
      await api.patch(`/platform/tenants/${tenant.id}/status`, { disabled, reason: reason.trim() });
      await reload();
      await reloadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function refreshDetail() {
    await reload();
    await reloadDetail();
  }

  return {
    items, page, setPage, pageSize: PAGE_SIZE, total,
    query, setQuery, submittedQuery, submitSearch,
    loading, error, setError, creating, setCreating, detail, busy, opening,
    reload, create, open, setStatus, refreshDetail, closeDetail, confirmNode,
  };
}
