import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { readPage } from '../../shared/domain/pagination';
import { RequestGate } from '../../shared/domain/requestGeneration';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { Organization, TenantPerson } from '../../shared/models/api';

export function usePersons({ token }: { token: string }) {
  const [persons, setPersons] = useState<TenantPerson[]>([]);
  const [page, setPage] = useState(1);
  const { confirm, confirmNode } = useConfirmDialog();
  const [total, setTotal] = useState(0);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [query, setQuery] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [binding, setBinding] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState<{ name: string; number: string; orgIds: number[] } | null>(null);
  const [detail, setDetail] = useState<TenantPerson | null>(null);
  const [busy, setBusy] = useState(false);
  // 列表与详情分别使用独立代次：快速切筛选/分页或连续打开不同人员时，旧响应不能覆盖新结果。
  const listGate = useRef(new RequestGate());
  const detailGate = useRef(new RequestGate());
  // 当前详情弹窗对应的人员 id；关闭后清空，避免旧人员的操作刷新覆盖新打开的详情。
  const detailId = useRef<number | null>(null);
  const mounted = useRef(true);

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
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), size: "50" });
      if (query.trim()) params.set('q', query.trim());
      if (orgFilter) params.set('organization_id', orgFilter);
      if (binding !== 'all') params.set('binding', binding);
      const [personPayload, orgResult] = await Promise.all([
        api.get<unknown>(`/tenant/persons?${params.toString()}`),
        orgs.length ? Promise.resolve({ items: orgs }) : api.get<{ items: Organization[] }>('/tenant/orgs'),
      ]);
      if (!mounted.current || !listGate.current.isCurrent(ticket)) return;
      const personResult = readPage<TenantPerson>(personPayload);
      setPersons(personResult.items); setTotal(personResult.total);
      if (!orgs.length) setOrgs(orgResult.items);
      setError('');
    } catch (err) {
      if (!mounted.current || !listGate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (mounted.current && listGate.current.isCurrent(ticket)) setLoading(false);
    }
  }
  useEffect(() => { void reload(); }, [orgFilter, binding, page]);

  async function create() {
    if (!creating) return;
    if (!creating.name.trim() || !creating.number.trim()) { setError('姓名与学号/工号都是必填'); return; }
    setBusy(true); setError('');
    try {
      await api.post('/tenant/persons', { name: creating.name.trim(), personnel_number: creating.number.trim(), organization_ids: creating.orgIds });
      setCreating(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '添加失败');
    } finally {
      setBusy(false);
    }
  }

  /** 详情请求按人隔离：只接受最新一次打开/刷新；关闭弹窗后旧响应不再写回。 */
  async function loadDetail(personId: number) {
    const ticket = detailGate.current.begin();
    try {
      const person = await api.get<TenantPerson>(`/tenant/persons/${personId}`);
      if (!mounted.current || !detailGate.current.isCurrent(ticket)) return;
      detailId.current = person.id;
      setDetail(person);
      setError('');
    } catch (err) {
      if (!mounted.current || !detailGate.current.isCurrent(ticket)) return;
      setError(err instanceof Error ? err.message : '加载失败');
    }
  }

  function closeDetail() {
    detailGate.current.invalidate();
    detailId.current = null;
    setDetail(null);
  }

  /** 只有当前详情仍属于该人员时才刷新，避免操作完成后把新打开的详情覆盖回旧人员。 */
  async function refreshDetailIfOpen(personId: number) {
    if (detailId.current === personId) await loadDetail(personId);
  }

  async function addToOrg(person: TenantPerson, organizationId: number) {
    setBusy(true); setError('');
    try {
      await api.post('/tenant/memberships', { person_id: person.id, organization_id: organizationId, role: 'member' });
      await refreshDetailIfOpen(person.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(person: TenantPerson, membershipId: number, role: 'member' | 'manager') {
    setBusy(true); setError('');
    try {
      await api.patch(`/tenant/memberships/${membershipId}`, { role });
      await refreshDetailIfOpen(person.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function removeMembership(person: TenantPerson, membershipId: number) {
    const ok = await confirm({
      title: `将「${person.name}」移出组织？`,
      body: <p>只会撤销租户内的组织归属，不会禁用个人账号，也不影响其日程与待办。</p>,
      confirmText: '移出组织',
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setError('');
    try {
      await api.del(`/tenant/memberships/${membershipId}`);
      await refreshDetailIfOpen(person.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function openPerson(person: TenantPerson) {
    // 先关闭上一个详情，避免新人员加载失败时仍显示旧人员的资料。
    detailGate.current.invalidate();
    detailId.current = null;
    setDetail(null);
    await loadDetail(person.id);
  }

  return { persons, page, setPage, total, orgs, query, setQuery, orgFilter, setOrgFilter, binding, setBinding, loading, error, setError, creating, setCreating, detail, closeDetail, busy, reload, create, addToOrg, changeRole, removeMembership, openPerson, confirmNode };
}
