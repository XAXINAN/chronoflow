import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { useConfirmDialog } from '../../shared/components/confirm';
import type { AdminMe, PlatformAdmin } from '../../shared/models/api';

export function useAdmins({ me }: { me: AdminMe }) {
  const [items, setItems] = useState<PlatformAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { confirm, confirmNode } = useConfirmDialog();
  // 竞态守卫：慢响应不得覆盖更新的数据。
  const generation = useRef(0);

  const reload = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const rows = await api.get<PlatformAdmin[]>('/platform/admins');
      if (request === generation.current) setItems(rows);
    } catch (err) {
      if (request === generation.current) setError(err instanceof Error ? err.message : '加载失败');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  function close() { setCreating(false); setUsername(''); setPassword(''); setShowPassword(false); setError(''); }

  async function create() {
    if (username.trim().length < 3 || password.length < 12) {
      setError('账号至少 3 个字符，密码至少 12 位');
      return;
    }
    setBusy(true); setError('');
    try {
      await api.post('/platform/admins', { username: username.trim(), password });
      close();
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : '创建失败'); }
    finally { setBusy(false); }
  }

  async function toggle(item: PlatformAdmin) {
    const disabling = !item.disabled;
    const result = await confirm({
      title: disabling ? `停用管理员「${item.username}」？` : `恢复管理员「${item.username}」？`,
      body: disabling
        ? <p>停用后该账号将立即失去平台管理后台的访问权限，无法再登录。此操作会写入审计日志。</p>
        : <p>恢复后该账号可重新登录平台管理后台。此操作会写入审计日志。</p>,
      // 与账号/租户停用保持一致：必须填写原因，否则审计无法追溯。
      requireReason: true,
      reasonLabel: `${disabling ? '停用' : '恢复'}原因（必填，将写入审计）`,
      confirmText: disabling ? '确认停用' : '确认恢复',
      danger: disabling,
      typedConfirmation: disabling && item.role === 'super_admin' ? item.username : undefined,
    });
    if (!result) return;

    setBusy(true); setError('');
    try {
      await api.patch(`/platform/admins/${item.id}/status`, { disabled: disabling, reason: result.reason });
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); }
    finally { setBusy(false); }
  }

  return {
    items, loading, busy, error, setError, creating, setCreating,
    username, setUsername, password, setPassword, showPassword, setShowPassword,
    close, create, toggle, reload,
    confirmNode,
  };
}
