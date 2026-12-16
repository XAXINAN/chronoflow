import { useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
import { useConfirmDialog } from '../../shared/components/confirm';

type Department = { id: number; tenantId: number; name: string; publicDepartmentId: number; parentId: number | null; highRisk: boolean };

export function DepartmentTreeActions({ token, current, departments, tenantAdmin, onChanged }: {
  token: string;
  current: Department;
  departments: Department[];
  tenantAdmin: boolean;
  onChanged: () => Promise<void>;
}) {
  const [parent, setParent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirm, confirmNode } = useConfirmDialog();

  // 顶层部门没有上级，移动无意义；非高危部门由服务端限制。
  if (!current.highRisk || (current.parentId === null && !tenantAdmin)) return null;

  async function move() {
    if (!parent) return;
    const ok = await confirm({
      title: `将「${current.name}」移动到所选上级部门？`,
      body: <p>移动后该部门及其内容将归属新的上级部门，权限与可见范围随之变化。此操作会记录审计。</p>,
      confirmText: '确认移动',
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setError('');
    try {
      await api.post(`/department-admin/organizations/${current.tenantId}/departments/${current.id}/move`, { parent_id: Number(parent), confirmed: true }, token);
      await onChanged();
      setParent('');
    } catch (err) { setError(err instanceof Error ? err.message : '移动失败'); }
    finally { setBusy(false); }
  }

  async function remove() {
    const ok = await confirm({
      title: `删除部门「${current.name}」？`,
      body: <>
        <p>删除后该部门身份立即失效，部门内容的可见范围会被移除。此操作不可恢复。</p>
        <p>若仍有下级部门，服务端会拒绝本次删除；该部门下已申领的账号会被撤销，成员需重新申领。</p>
      </>,
      confirmText: '确认删除',
      danger: true,
      typedConfirmation: current.name,
    });
    if (!ok) return;
    setBusy(true); setError('');
    try {
      await api.post(`/department-admin/organizations/${current.tenantId}/departments/${current.id}/delete`, { confirmed: true }, token);
      await onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : '删除失败'); }
    finally { setBusy(false); }
  }

  const parentOptions = departments.filter(
    department => department.tenantId === current.tenantId && department.highRisk && department.id !== current.id,
  );

  return <section className="panel">
    <div className="panel-head"><h2>部门层级</h2></div>
    <ErrorBar message={error} onClose={() => setError('')} />
    <div className="form-row">
      <select aria-label="新上级部门" value={parent} onChange={event => setParent(event.target.value)}>
        <option value="">选择新上级部门</option>
        {tenantAdmin && current.parentId !== null && <option value="0">设为一级部门</option>}
        {parentOptions.map(department =>
          <option key={department.id} value={department.id}>{department.name}（{department.publicDepartmentId}）</option>)}
      </select>
      <button type="button" className="button ghost" disabled={busy || !parent} onClick={() => void move()}>调整层级</button>
      <button type="button" className="button ghost danger-action" disabled={busy} onClick={() => void remove()}>删除部门</button>
    </div>
    {parentOptions.length === 0 && <p className="modal-hint">当前没有可作为上级的部门。</p>}
    {confirmNode}
  </section>;
}
