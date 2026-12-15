import { UserCheck } from 'lucide-react';
import { ErrorBar } from '../../shared/components/shell';

// ---------------- 批量导入 ----------------


import { useImportPanel } from './useImportPanel';
export function ImportPanel({ token }: { token: string }) {
  const { csv, setCsv, preview, setPreview, error, setError, busy, run, summary } = useImportPanel({ token });

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <section className="panel">
      <div className="panel-head"><div><h2>粘贴 CSV</h2><p>表头需包含姓名、学号；组织列可选，多个组织用逗号分隔。</p></div><button className="button ghost" onClick={() => void run(true)} disabled={busy}>预览</button></div>
      <textarea className="csv-input" disabled={busy} value={csv} onChange={e => { setCsv(e.target.value); setPreview(null); }} aria-label="CSV 内容" rows={8} spellCheck={false} />
    </section>
    {preview && <section className="panel">
      <div className="panel-head">
        <div><h2>预览结果</h2><p>可导入 {summary?.ok ?? 0} 行；重复 {summary?.duplicate ?? 0}；组织缺失 {summary?.org_missing ?? 0}；错误 {summary?.error ?? 0}。</p></div>
        <button className="button primary" disabled={busy || !summary || summary.ok === 0} onClick={() => void run(false)}><UserCheck size={16} /> 确认导入</button>
      </div>
      {summary?.created !== undefined && <div className="alert success"><span>已导入 {summary.created} 名人员。</span><button onClick={() => setPreview(null)}>×</button></div>}
      <div className="table-wrap"><table>
        <thead><tr><th>行</th><th>姓名</th><th>学号</th><th>组织</th><th>结果</th></tr></thead>
        <tbody>
          {preview.rows.map(row => <tr key={row.line}>
            <td>{row.line}</td><td>{row.name || '—'}</td><td>{row.personnel_number || '—'}</td><td>{row.organization || '—'}</td>
            <td>{row.status === 'ok' ? <span className="status"><i />可导入</span> : <span className="status disabled"><i />{row.message}</span>}</td>
          </tr>)}
        </tbody>
      </table></div>
    </section>}
  </>;
}
