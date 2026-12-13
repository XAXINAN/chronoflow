import { useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/services/api';
import type { Organization } from '../../shared/models/api';
import { flattenOrganizations } from './organizationTree';

export function useOrganizations() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [scope, setScope] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string; parentId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  async function reload() {
    setLoading(true);
    try {
      const result = await api.get<{ items: Organization[]; scope: string }>('/tenant/orgs');
      setOrgs(result.items);
      setSelectedId(current => result.items.some(org => org.id === current) ? current : result.items[0]?.id ?? null);
      setScope(result.scope);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void reload(); }, []);

  const tree = useMemo(() => flattenOrganizations(orgs), [orgs]);

  async function create() {
    if (!name.trim()) { setError('请填写组织名称'); return; }
    setBusy(true); setError('');
    try {
      await api.post('/tenant/orgs', { name: name.trim(), parent_id: parentId ? Number(parentId) : null });
      setName('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true); setError('');
    try {
      await api.patch(`/tenant/orgs/${editing.id}`, { name: editing.name.trim(), move: true, parent_id: editing.parentId ? Number(editing.parentId) : null });
      setEditing(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(org: Organization) {
    if (!org.disabled && (org.member_count > 0 || orgs.some(row => row.parent_id === org.id))) {
      setError('该组织仍有下级组织或成员，请先处理下级组织与成员归属后再停用。');
      return;
    }
    setBusy(true); setError('');
    try {
      await api.patch(`/tenant/orgs/${org.id}/status`, { disabled: !org.disabled });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return { orgs, scope, loading, error, setError, name, setName, parentId, setParentId, editing, setEditing, busy, selectedId, setSelectedId, reload, tree, create, saveEdit, toggle };
}
