import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { PlatformTenant, PlatformTenantDetail } from '../../shared/models/api';

export function usePlatformTenants() {
  const [items, setItems] = useState<PlatformTenant[]>([]);
  const [query, setQuery] = useState('');
  const { confirm, confirmNode } = useConfirmDialog();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState('');
  const [detail, setDetail] = useState<PlatformTenantDetail | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    setLoading(true);
    try {
      setItems(await api.get<PlatformTenant[]>('/platform/tenants'));
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void reload(); }, []);

  async function create() {
    if (creating.trim().length < 2) { setError('租户名称至少 2 个字符'); return; }
    setBusy(true); setError('');
    try {
      await api.post('/platform/tenants', { name: creating.trim() });
      setCreating('');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '开通失败');
    } finally {
      setBusy(false);
    }
  }

  async function open(tenant: PlatformTenant) {
    setBusy(true); setError('');
    try {
      setDetail(await api.get<PlatformTenantDetail>(`/platform/tenants/${tenant.id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      setBusy(false);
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
      if (detail?.id === tenant.id) setDetail(await api.get<PlatformTenantDetail>(`/platform/tenants/${tenant.id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function refreshDetail() {
    await reload();
    if (detail) setDetail(await api.get<PlatformTenantDetail>(`/platform/tenants/${detail.id}`));
  }

  const shown = items.filter(item => !query.trim() || item.name.includes(query.trim()) || (item.code || '').toUpperCase() === query.trim().toUpperCase());

  return { items, query, setQuery, loading, error, setError, creating, setCreating, detail, setDetail, busy, reload, create, open, setStatus, shown, refreshDetail, confirmNode };
}
