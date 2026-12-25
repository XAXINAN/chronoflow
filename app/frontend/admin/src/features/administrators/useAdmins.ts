import { useState } from 'react';
import { errorMessage } from '../../shared/domain/errors';
import { validateActionReason } from '../../shared/domain/validation';
import { usePagedQuery } from '../../shared/hooks/usePagedQuery';
import type { PlatformAdmin } from '../../shared/models/api';
import { validateNewAdmin } from './adminRules';
import { ADMIN_PAGE_SIZE, changeAdminStatus, createAdmin, listAdmins } from './api';

export function useAdmins() {
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { items, total, page, setPage, pageSize, loading, error, setError, reload } = usePagedQuery<PlatformAdmin>(
    (nextPage, size) => listAdmins({ page: nextPage, size }),
    { pageSize: ADMIN_PAGE_SIZE },
  );

  function close() { setCreating(false); setUsername(''); setPassword(''); setShowPassword(false); setError(''); }

  async function create() {
    const validation = validateNewAdmin(username, password);
    if (validation) { setError(validation); return; }
    setBusy(true); setError('');
    try {
      await createAdmin({ username: username.trim(), password });
      close();
      await reload();
    } catch (err) { setError(errorMessage(err, '创建失败')); }
    finally { setBusy(false); }
  }

  async function setStatus(item: PlatformAdmin, disabled: boolean, reason: string) {
    const validation = validateActionReason(reason);
    if (validation) { setError(validation); return; }
    setBusy(true); setError('');
    try {
      await changeAdminStatus(item.id, { disabled, reason: reason.trim() });
      await reload();
    } catch (err) { setError(errorMessage(err, '操作失败')); }
    finally { setBusy(false); }
  }

  return {
    items, total, page, setPage, pageSize, loading, busy, error, setError, creating, setCreating,
    username, setUsername, password, setPassword, showPassword, setShowPassword,
    close, create, setStatus, reload,
  };
}
