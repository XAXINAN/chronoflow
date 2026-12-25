import { useEffect, useState } from 'react';
import { StatusPill } from '../../shared/components/shell';
import { listAppVersions, setAppVersionDisabled, type AdminAppVersion } from './api';

export function AppVersions() {
  const [items, setItems] = useState<AdminAppVersion[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function reload() {
    try { setItems(await listAppVersions()); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : '加载失败'); }
  }
  useEffect(() => { void reload(); }, []);

  async function toggle(item: AdminAppVersion) {
    setBusy(item.version_code); setError(''); setNotice('');
    try {
      await setAppVersionDisabled(item.version_code, !item.disabled);
      setNotice(item.disabled ? `已恢复 ${item.version}` : `已停用 ${item.version}，该版本用户将收到强制更新公告`);
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : '操作失败'); }
    finally { setBusy(null); }
  }

  return <>
    {error && <p className="error">{error}</p>}{notice && <p className="subtle">{notice}</p>}
    <section className="panel">
      <div className="panel-head"><h2>版本分发控制</h2></div>
      <p className="subtle">停用后，该版本用户会立即收到不可关闭的软件更新公告，必须更新到当前最新版；该版本也不再作为更新目标分发。后台可随时恢复启用。</p>
      <p className="subtle">当前最新版本不可停用；仅 versionCode 12 及以上的历史版本支持强制更新。</p>
      {items.length === 0 ? <p className="subtle">暂无版本记录</p> : <div className="table-wrap"><table>
        <thead><tr><th>版本</th><th>versionCode</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.version_code}>
          <td><b>{item.version}</b>{item.latest && <small>当前最新版本</small>}</td>
          <td>{item.version_code}</td>
          <td><StatusPill disabled={item.disabled} onText="可用" offText="已停用" /></td>
          <td>{item.latest
            ? <span className="subtle">最新版本不可停用</span>
            : !item.supported
              ? <span className="subtle">旧版不支持强制更新</span>
              : <button className="button ghost" disabled={busy !== null} onClick={() => void toggle(item)}>{item.disabled ? '恢复启用' : '停用版本'}</button>}
          </td>
        </tr>)}</tbody></table></div>}
    </section>
  </>;
}
