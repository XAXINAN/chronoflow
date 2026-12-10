import { ACTION_LABELS, formatTime } from '../../shared/domain/presentation';
import { Empty, ErrorBar, StatusPill } from '../../shared/components/shell';
import { usePlatformAccounts } from './usePlatformAccounts';

// ---------------- 个人账户 ----------------

export function Accounts({ token }: { token: string }) {
  const { items, page, setPage, total, query, setQuery, loading, error, setError, detail, closeDetail, busy, reload, open, toggle, confirmNode } = usePlatformAccounts(token);

  return <>
    <ErrorBar message={error} onClose={() => setError('')} />
    <section className="panel">
      <div className="panel-head">
        <div><h2>注册账号</h2></div>
        <div className="filters"><div className="search-box"><input value={query} onChange={e => setQuery(e.target.value)} aria-label="搜索用户 ID 或手机号" placeholder="用户 ID / 手机号" onKeyDown={e => e.key === 'Enter' && (page === 1 ? void reload() : setPage(1))} /></div><button className="button ghost" onClick={() => page === 1 ? void reload() : setPage(1)}>搜索</button></div>
      </div>
      {loading ? <div className="loading">加载中…</div> : <div className="table-wrap"><table>
        <thead><tr><th>用户</th><th>注册时间</th><th>所属租户</th><th>状态</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {items.map(account => <tr key={account.id}>
            <td><div className="user-cell"><span className="user-avatar">{account.nickname.slice(0, 1)}</span><div><button className="row-link" onClick={() => void open(account)}>{account.nickname}</button><small>{account.phone_masked} · ID {account.id}</small></div></div></td>
            <td>{formatTime(account.created_at)}</td>
            <td>{account.tenants.length ? account.tenants.map(t => t.name).join('、') : <span className="subtle">未加入</span>}</td>
            <td><StatusPill disabled={account.disabled} onText="可登录" offText="已限制" /></td>
            <td className="align-right"><button className={`text-action ${account.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={e => { e.stopPropagation(); void toggle(account); }}>{account.disabled ? '恢复登录' : '限制登录'}</button></td>
          </tr>)}
        </tbody>
      </table>{items.length === 0 && <Empty text="没有匹配的账号" />}</div>}
    {total > 50 && <div className="pagination"><span>共 {total} 个账号 · 第 {page} 页</span><button className="button ghost" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>上一页</button><button className="button ghost" disabled={page * 50 >= total || loading} onClick={() => setPage(page + 1)}>下一页</button></div>}
    </section>
    {detail && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && closeDetail()}>
      <div className="edit-modal">
        <div className="modal-head"><div><p className="eyebrow">账号 {detail.id}</p><h2>{detail.nickname}</h2></div><button className="icon-button" onClick={() => closeDetail()}>×</button></div>
        <div className="detail-grid">
          <div><span>手机号</span>{detail.phone_masked}</div>
          <div><span>注册时间</span>{formatTime(detail.created_at)}</div>
          <div><span>登录状态</span>{detail.disabled ? '已限制' : '正常'}</div>
          <div><span>实名认证</span>{detail.real_name_verified ? '已认证' : '未认证'}</div>
        </div>
        <h3 className="sub-title">所属租户</h3>
        {detail.tenants.length === 0 ? <p className="subtle">该账号未加入任何租户。</p> : <div className="table-wrap"><table><thead><tr><th>租户</th><th>人员</th><th>状态</th></tr></thead><tbody>
          {detail.tenants.map(t => <tr key={`${t.id}-${t.personnel_number}`}><td>{t.name} <small className="table-sub">{t.code}</small></td><td>{t.person_name} · {t.personnel_number}</td><td>{t.disabled ? '已停用' : '正常'}</td></tr>)}
        </tbody></table></div>}
        <h3 className="sub-title">状态变更记录</h3>
        {detail.status_history.length === 0 ? <p className="subtle">暂无记录。</p> : <ul className="audit-list">
          {detail.status_history.map(row => <li key={row.id}><b>{ACTION_LABELS[row.action] ?? row.action}</b> · {formatTime(row.created_at)}<span>原因：{row.reason || '—'}</span></li>)}
        </ul>}
        
      </div>
    </div>}
      {confirmNode}
    </>;
}
