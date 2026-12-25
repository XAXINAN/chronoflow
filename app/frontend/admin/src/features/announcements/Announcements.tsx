import { useEffect, useState } from 'react';
import { createAnnouncement, listAnnouncements, setAnnouncementActive, type AdminAnnouncement } from './api';
import { buildAnnouncementPayload, type AnnouncementForm } from './payload';

const empty: AnnouncementForm = { kind: 'notice', title: '', body: '', level: 'info', dismissible: true, action_label: '', action_url: '', min_version_code: '', max_version_code: '' };

export function Announcements() {
  const [items, setItems] = useState<AdminAnnouncement[]>([]);
  const [form, setForm] = useState<AnnouncementForm>(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const updateRangeInvalid = form.kind === 'software_update' && (!form.min_version_code || Number(form.min_version_code) < 11);

  async function reload() {
    try { setItems(await listAnnouncements()); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : '加载失败'); }
  }
  useEffect(() => { void reload(); }, []);

  async function publish() {
    setBusy(true); setError(''); setNotice('');
    try {
      await createAnnouncement(buildAnnouncementPayload(form));
      setForm(empty); setNotice('公告已发布'); await reload();
    } catch (e) { setError(e instanceof Error ? e.message : '发布失败'); }
    finally { setBusy(false); }
  }

  async function toggle(item: AdminAnnouncement) {
    setBusy(true);
    try { await setAnnouncementActive(item.id, !item.active); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : '操作失败'); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p className="error">{error}</p>}{notice && <p className="subtle">{notice}</p>}
    <section className="panel"><div className="panel-head"><h2>发布公告</h2></div>
      <label>公告类型<select value={form.kind} onChange={e => {
        const kind = e.target.value as AnnouncementForm['kind'];
        setForm(previous => ({ ...previous, kind, min_version_code: kind === 'software_update' && Number(previous.min_version_code || 0) < 11 ? '11' : previous.min_version_code }));
      }}>
        <option value="notice">普通公告</option><option value="software_update">软件更新</option>
      </select></label>
      {form.kind === 'software_update' && <p className="subtle">用户在公告内直接下载并安装更新，不需要填写外链。只支持 versionCode 11 及以上客户端，最低版本号须不低于 11。</p>}
      <label>标题<input value={form.title} maxLength={200} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
      <label>正文<textarea value={form.body} maxLength={4000} rows={5} onChange={e => setForm({ ...form, body: e.target.value })} /></label>
      <label>级别<select value={form.level} onChange={e => setForm({ ...form, level: e.target.value as AnnouncementForm['level'] })}>
        <option value="info">普通</option><option value="warning">注意</option><option value="critical">重要</option>
      </select></label>
      {form.kind === 'notice' && <>
        <label>动作按钮文字<input value={form.action_label} maxLength={40} onChange={e => setForm({ ...form, action_label: e.target.value })} /></label>
        <label>官方链接<input value={form.action_url} placeholder="https://chronocloud.top/..." onChange={e => setForm({ ...form, action_url: e.target.value })} /></label>
      </>}
      <label>{form.kind === 'software_update' ? '最低版本号（至少 11）' : '最低版本号（可空）'}<input value={form.min_version_code} onChange={e => setForm({ ...form, min_version_code: e.target.value })} /></label>
      <label>最高版本号（可空）<input value={form.max_version_code} onChange={e => setForm({ ...form, max_version_code: e.target.value })} /></label>
      <label><input type="checkbox" checked={form.dismissible} onChange={e => setForm({ ...form, dismissible: e.target.checked })} /> 允许稍后关闭</label>
      <button className="button primary" disabled={busy || !form.title.trim() || !form.body.trim() || updateRangeInvalid} onClick={() => void publish()}>发布公告</button>
    </section>
    <section className="panel"><div className="panel-head"><h2>历史公告</h2></div>
      {items.length === 0 ? <p className="subtle">暂无公告</p> : <div className="table-wrap"><table>
        <thead><tr><th>标题</th><th>类型</th><th>级别</th><th>版本范围</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.id}>
          <td>{item.title}<small>{item.body}</small></td><td>{item.kind === 'software_update' ? '软件更新' : '普通公告'}</td><td>{item.level}</td>
          <td>{item.min_version_code ?? '不限'} ~ {item.max_version_code ?? '不限'}</td>
          <td>{item.active ? '生效中' : '已下线'}</td>
          <td><button className="button ghost" disabled={busy} onClick={() => void toggle(item)}>{item.active ? '下线' : '重新上线'}</button></td>
        </tr>)}</tbody></table></div>}
    </section>
  </>;
}
