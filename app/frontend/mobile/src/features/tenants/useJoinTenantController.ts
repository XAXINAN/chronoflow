import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppDialog } from '../../shared/components/AppDialog';
import type { AccountProfile, JoinLookupResult, JoinRequestItem, MyTenant, TenantProfile } from '../../shared/models/api';
import { api } from '../../shared/services/api';

export function useJoinTenantController(token: string, account: AccountProfile | null, onChanged: () => void) {
  const dialog = useAppDialog();
  const joined: TenantProfile | null = account?.tenant ?? null;
  const [tenants, setTenants] = useState<MyTenant[]>([]);
  const [requests, setRequests] = useState<JoinRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tenantCode, setTenantCode] = useState('');
  const [personnelNumber, setPersonnelNumber] = useState('');
  const [lookup, setLookup] = useState<JoinLookupResult | null>(null);

  const reload = useCallback(async () => {
    try {
      const [nextTenants, nextRequests] = await Promise.all([
        api<MyTenant[]>('/me/tenants', token),
        api<JoinRequestItem[]>('/me/tenants/requests', token),
      ]);
      setTenants(nextTenants);
      setRequests(nextRequests);
    } catch (error) {
      dialog.alert('无法加载租户信息', error instanceof Error ? error.message : '请稍后重试。');
    } finally {
      setLoading(false);
    }
  }, [dialog, token]);

  useEffect(() => { void reload(); }, [reload]);

  const pendingRequest = useMemo(() => requests.find(item => item.status === 'pending') ?? null, [requests]);
  const recentRequests = useMemo(() => requests.filter(item => item.status !== 'approved').slice(0, 5), [requests]);

  async function search() {
    if (!tenantCode.trim() || !personnelNumber.trim()) {
      dialog.alert('请填写完整', '请输入老师提供的租户 ID 和你的学号/工号。');
      return;
    }
    setBusy(true);
    setLookup(null);
    try {
      const result = await api<JoinLookupResult>('/me/tenants/lookup', token, {
        method: 'POST',
        body: JSON.stringify({ tenant_code: tenantCode.trim(), personnel_number: personnelNumber.trim() }),
      });
      setLookup(result);
    } catch (error) {
      dialog.alert('没有找到对应记录', error instanceof Error ? error.message : '请确认租户 ID 与学号/工号是否正确。');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!lookup) return;
    setBusy(true);
    try {
      await api('/me/tenants/join', token, { method: 'POST', body: JSON.stringify({ lookup_token: lookup.lookup_token }) });
      setLookup(null);
      setPersonnelNumber('');
      await reload();
      onChanged();
      dialog.alert('申请已提交', '管理员需要核实你的身份，审核通过后即可看到所属组织。');
    } catch (error) {
      dialog.alert('提交失败', error instanceof Error ? error.message : '请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(item: JoinRequestItem) {
    setBusy(true);
    try {
      await api(`/me/tenants/requests/${item.id}/withdraw`, token, { method: 'POST' });
      await reload();
      onChanged();
    } catch (error) {
      dialog.alert('撤回失败', error instanceof Error ? error.message : '请稍后重试。');
    } finally {
      setBusy(false);
    }
  }

  return { loading, busy, tenantCode, setTenantCode, personnelNumber, setPersonnelNumber, lookup, setLookup, joined, pendingRequest, recentRequests, search, submit, withdraw };
}
