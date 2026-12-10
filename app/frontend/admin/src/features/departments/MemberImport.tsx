import { useRef, useState } from 'react';
import { api } from '../../shared/services/api';
import { ErrorBar } from '../../shared/components/shell';
import { useConfirmDialog } from '../../shared/components/confirm';

type Result = { created: number; failed: number; rows: { row: number; status: string; reason: string }[] };

export function MemberImport({ token, tenant, department, onImported }: {
  token: string;
  tenant: number;
  department: number;
  onImported: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { confirm, confirmNode } = useConfirmDialog();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    if (file.size === 0 || file.size > 1024 * 1024 || !file.name.toLowerCase().endsWith('.xlsx')) {
      setError('请选择不超过 1 MiB 的非空 .xlsx 文件');
      return;
    }
    const ok = await confirm({
      title: '向当前部门批量创建成员？',
      body: <>
        <p>将通过校验的行立即创建为部门成员账号，并生成初始凭证。</p>
        <p>文件：<b>{file.name}</b></p>
      </>,
      confirmText: '开始导入',
    });
    if (!ok) return;

    setBusy(true); setError(''); setResult(null);
    try {
      const output = await api.postFile<Result>(
        `/department-admin/organizations/${tenant}/departments/${department}/accounts/import`, file, token,
      );
      setResult(output);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      try { await onImported(); }
      catch { setError('导入已完成，但成员列表刷新失败，请手动刷新列表'); }
    } catch (err) { setError(err instanceof Error ? err.message : '导入失败'); }
    finally { setBusy(false); }
  }

  return <section className="panel">
    <div className="panel-head"><h2>批量创建部门成员</h2></div>
    <ErrorBar message={error} onClose={() => setError('')} />
    <p className="modal-hint">上传一个不超过 1 MiB 的 .xlsx 文件，首行为“工号/学号”和“初始密码”。两列均设为文本，最多 500 行；通过的行会立即创建。</p>
    <form onSubmit={event => void submit(event)}>
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label="选择成员 Excel 文件"
        disabled={busy}
        onChange={event => { setFile(event.target.files?.[0] ?? null); setResult(null); setError(''); }}
      />
      <button type="submit" className="button primary" disabled={busy || !file}>{busy ? '导入中…' : '导入成员'}</button>
    </form>
    {result && <>
      <p role="status">成功 {result.created} 行，失败 {result.failed} 行。</p>
      <div className="table-wrap"><table>
        <thead><tr><th scope="col">行号</th><th scope="col">结果</th><th scope="col">原因</th></tr></thead>
        <tbody>{result.rows.map(row => <tr key={row.row}>
          <td>{row.row}</td>
          <td>{row.status === 'created' ? '已创建' : '失败'}</td>
          <td>{row.reason || '—'}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
    {confirmNode}
  </section>;
}
