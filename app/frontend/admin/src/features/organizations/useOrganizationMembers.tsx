import { useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { RequestGate } from '../../shared/domain/requestGeneration';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { Organization, TenantPerson } from '../../shared/models/api';

export function useOrganizationMembers({ org, orgs, onChanged }: { org: Organization; orgs: Organization[]; onChanged: () => Promise<void> }) {
  const [members, setMembers] = useState<TenantPerson[]>([]);
  const [total, setTotal] = useState(0);
  const { confirm, confirmNode } = useConfirmDialog();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TenantPerson[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);
  // 切换组织会通过 key 卸载本实例；页面/刷新仍可能乱序，代次守卫只允许最新响应写入。
  const membersGate = useRef(new RequestGate());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const gate = membersGate.current;
    return () => { mounted.current = false; gate.invalidate(); };
  }, []);

  useEffect(() => {
    const ticket = membersGate.current.begin();
    setLoading(true);
    api.get<{ total: number; items: TenantPerson[] }>(`/tenant/persons?organization_id=${org.id}&page=${page}&size=50`)
      .then(result => {
        if (!mounted.current || !membersGate.current.isCurrent(ticket)) return;
        setMembers(result.items); setTotal(result.total); setError('');
      })
      .catch(err => {
        if (!mounted.current || !membersGate.current.isCurrent(ticket)) return;
        setError(err instanceof Error ? err.message : '加载成员失败');
      })
      .finally(() => {
        if (!mounted.current || !membersGate.current.isCurrent(ticket)) return;
        setLoading(false);
      });
  }, [org.id, page, revision]);

  async function refresh() {
    setRevision(value => value + 1);
    await onChanged();
  }
  async function search() {
    if (!query.trim()) { setError('请输入姓名或学号 / 工号搜索'); return; }
    setBusy(true); setError('');
    try {
      const result = await api.get<{ total: number; items: TenantPerson[] }>(`/tenant/persons?q=${encodeURIComponent(query.trim())}&size=50`);
      setResults(result.items); setSearchTotal(result.total); setSearched(true);
    } catch (err) { setError(err instanceof Error ? err.message : '搜索失败'); }
    finally { setBusy(false); }
  }
  async function add(person: TenantPerson) {
    setBusy(true); setError('');
    try {
      await api.post('/tenant/memberships', { person_id: person.id, organization_id: org.id, role: 'member' });
      setResults(rows => rows.map(row => row.id === person.id ? { ...row, memberships: [...row.memberships, { id: 0, organization_id: org.id, organization_name: org.name, organization_disabled: org.disabled, role: 'member' }] } : row));
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '添加失败'); }
    finally { setBusy(false); }
  }
  async function changeMembership(person: TenantPerson, role: 'member' | 'manager' | 'remove') {
    const membership = person.memberships.find(item => item.organization_id === org.id);
    if (!membership) return;
    if (role === 'remove') {
      const ok = await confirm({
        title: `将「${person.name}」移出「${org.name}」？`,
        body: <p>个人账号、日程和待办不受影响。</p>,
        confirmText: '移出',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true); setError('');
    try {
      if (role === 'remove') await api.del(`/tenant/memberships/${membership.id}`);
      else await api.patch(`/tenant/memberships/${membership.id}`, { role });
      if (role === 'remove' && members.length === 1 && page > 1) setPage(page - 1);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); }
    finally { setBusy(false); }
  }
  const parent = orgs.find(item => item.id === org.parent_id);
  const children = orgs.filter(item => item.parent_id === org.id);
  return { members, total, page, setPage, loading, busy, error, setError, adding, setAdding, query, setQuery, results, searched, setSearched, searchTotal, search, add, changeMembership, parent, children, confirmNode };
}
