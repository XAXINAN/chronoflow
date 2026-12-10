import { useEffect, useState } from 'react';
import { api } from '../../shared/services/api';
import type { PlatformTenantDetail } from '../../shared/models/api';

export function useTenantAdminDialog({ tenant, onClose, onChanged }: { tenant: PlatformTenantDetail; onClose: () => void; onChanged: () => Promise<void> }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const existing = tenant.admins.find(row => row.role === 'tenant_admin');

  async function submit() {
    setBusy(true); setError('');
    try {
      await api.post(`/platform/tenants/${tenant.id}/admin`, { new_username: username.trim(), initial_password: password });
      await onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  return { username, setUsername, password, setPassword, busy, error, setError, submit, existing };
}
