import { useConfirmDialog } from '../../shared/components/confirm';
import { Modal } from '../../shared/components/modal';
import { EmptyOrError, ErrorBar, Pagination, StatusPill } from '../../shared/components/shell';
import { actionLabel, formatTime } from '../../shared/domain/presentation';
import type { PlatformAccount } from '../../shared/models/api';
import type { AccountStatusFilter } from './api';
import { usePlatformAccounts } from './usePlatformAccounts';

// ---------------- 个人账户 ----------------

export function Accounts() {
  const { items, page, setPage, pageSize, total, query, setQuery, statusFilter, setStatusFilter, loading, error, setError, detail, closeDetail, busy, reload, open, setStatus } = usePlatformAccounts();
  const { confirm, confirmNode } = useConfirmDialog();

  async function toggle(account: PlatformAccount) {
    const disabled = !account.disabled;
    const answer = await confirm({
      title: disabled ? '限制该账号登录？' : '恢复该账号登录？',
      body: disabled
        ? <p>限制后该账号将无法登录。此操作会写入审计。</p>
        : <p>恢复后该账号可重新登录。此操作会写入审计。</p>,
      requireReason: true,
      reasonLabel: `${disabled ? '限制' : '恢复'}原因（必填，将写入审计）`,
      confirmText: disabled ? '确认限制' : '确认恢复',
      danger: disabled,
    });
    if (!answer?.reason) return;
    await setStatus(account, disabled, answer.reason);
  }

  return <>
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />
    <section className="panel">
      <div className="panel-head">
        <div><h2>注册账号</h2></div>
        <div className="filters">
          <div className="search-box"><input value={query} onChange={e => setQuery(e.target.value)} aria-label="搜索时纪号、用户 ID 或手机号" placeholder="时纪号 / 手机号 / 用户 ID" onKeyDown={e => e.key === 'Enter' && (page === 1 ? void reload() : setPage(1))} /></div>
          <select className="inline-select" value={statusFilter} onChange={e => { setPage(1); setStatusFilter(e.target.value as AccountStatusFilter); }}>
            <option value="all">全部状态</option>
            <option value="active">可登录</option>
            <option value="disabled">已限制</option>
          </select>
          <button className="button ghost" onClick={() => page === 1 ? void reload() : setPage(1)}>搜索</button>
        </div>
      </div>
      {loading ? <div className="loading">加载中…</div> : <EmptyOrError error={error} empty={items.length === 0} emptyText="没有匹配的账号">
        <div className="table-wrap"><table>
          <thead><tr><th>用户</th><th>注册时间</th><th>状态</th><th className="align-right">操作</th></tr></thead>
          <tbody>
            {items.map(account => <tr key={account.id}>
              <td><div className="user-cell"><span className="user-avatar">{account.nickname.slice(0, 1)}</span><div><button className="row-link" onClick={() => void open(account)}>{account.nickname}</button><small>{account.phone_masked} · 时纪号 {account.chronoflow_number}</small></div></div></td>
              <td>{formatTime(account.created_at)}</td>
              <td><StatusPill disabled={account.disabled} onText="可登录" offText="已限制" /></td>
              <td className="align-right"><button className={`text-action ${account.disabled ? '' : 'danger-action'}`} disabled={busy} onClick={e => { e.stopPropagation(); void toggle(account); }}>{account.disabled ? '恢复登录' : '限制登录'}</button></td>
            </tr>)}
          </tbody>
        </table></div>
      </EmptyOrError>}
      <Pagination page={page} total={total} pageSize={pageSize} onChange={setPage} unit="个账号" disabled={loading} hideWhenSinglePage />
    </section>
    {detail && <Modal title={detail.nickname} eyebrow={`账号 ${detail.id}`} onClose={closeDetail}>
      <div className="detail-grid">
        <div><span>手机号</span>{detail.phone_masked}</div>
        <div><span>时纪号</span>{detail.chronoflow_number}</div>
        <div><span>注册时间</span>{formatTime(detail.created_at)}</div>
        <div><span>登录状态</span>{detail.disabled ? '已限制' : '正常'}</div>
        <div><span>实名认证</span>{detail.real_name_verified ? '已认证' : '未认证'}</div>
      </div>
      <h3 className="sub-title">状态变更记录</h3>
      {detail.status_history.length === 0 ? <p className="subtle">暂无记录。</p> : <ul className="audit-list">
        {detail.status_history.map(row => <li key={row.id}><b>{actionLabel(row.action)}</b> · {formatTime(row.created_at)}<span>原因：{row.reason || '—'}</span></li>)}
      </ul>}
    </Modal>}
    {confirmNode}
  </>;
}
