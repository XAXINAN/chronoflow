import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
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

  async function reload() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), size: "50" });
      if (query.trim()) params.set('q', query.trim());
      if (orgFilter) params.set('organization_id', orgFilter);
      if (binding !== 'all') params.set('binding', binding);
      const [personResult, orgResult] = await Promise.all([
        api.get<{ total: number; items: TenantPerson[] }>(`/tenant/persons?${params.toString()}`),
        orgs.length ? Promise.resolve({ items: orgs }) : api.get<{ items: Organization[] }>('/tenant/orgs'),
      ]);
      setPersons(personResult.items); setTotal(personResult.total);
      if (!orgs.length) setOrgs(orgResult.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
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

  async function addToOrg(person: TenantPerson, organizationId: number) {
    setBusy(true); setError('');
    try {
      await api.post('/tenant/memberships', { person_id: person.id, organization_id: organizationId, role: 'member' });
      setDetail(await api.get<TenantPerson>(`/tenant/persons/${person.id}`));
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
      setDetail(await api.get<TenantPerson>(`/tenant/persons/${person.id}`));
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
      setDetail(await api.get<TenantPerson>(`/tenant/persons/${person.id}`));
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function openPerson(person: TenantPerson) {
    try { setDetail(await api.get<TenantPerson>(`/tenant/persons/${person.id}`)); }
    catch (err) { setError(err instanceof Error ? err.message : '加载失败'); }
  }

  return { persons, page, setPage, total, orgs, query, setQuery, orgFilter, setOrgFilter, binding, setBinding, loading, error, setError, creating, setCreating, detail, setDetail, busy, reload, create, addToOrg, changeRole, removeMembership, openPerson, confirmNode };
}
