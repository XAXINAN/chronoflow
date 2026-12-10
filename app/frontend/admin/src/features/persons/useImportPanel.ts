import { useState } from 'react';
import { api } from '../../shared/services/api';
import type { ImportResult } from '../../shared/models/api';

const SAMPLE = '姓名,学号,组织\n张小明,2026001,一班\n李华,2026002,"一班,二班"';

export function useImportPanel({ token }: { token: string }) {
  const [csv, setCsv] = useState(SAMPLE);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(dryRun: boolean) {
    setBusy(true); setError('');
    try {
      const result = await api.post<ImportResult>(dryRun ? '/tenant/persons/import/preview' : '/tenant/persons/import', { csv_text: csv, dry_run: dryRun });
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setBusy(false);
    }
  }

  const summary = preview?.summary;

  return { csv, setCsv, preview, setPreview, error, setError, busy, run, summary };
}
