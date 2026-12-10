import { Empty, ErrorBar } from '../../shared/components/shell';
import { formatTime } from '../../shared/domain/presentation';
import type { useOrganizationNotifications } from './useOrganizationNotifications';

/**
 * 部门工作台的站内通知面板。
 *
 * 入口位置说明：组织关键操作（主管理员交接、组织注销等）的通知由服务端按个人账号写入，
 * 不属于「当前选中的部门」，因此放在工作台一级入口，而不是某个部门详情内。
 */
export function OrganizationNotifications({ controller }: { controller: ReturnType<typeof useOrganizationNotifications> }) {
  const { items, hasMore, loading, loadingMore, error, setError, busyId, unreadCount, reload, loadMore, markRead } = controller;

  return <>
    <ErrorBar message={error} onClose={() => setError('')} onRetry={() => void reload()} />
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>站内通知</h2>
          <p>主管理员交接、组织注销等关键操作会通知到你的个人账号；通知不随当前选择的部门变化。</p>
        </div>
        <span className={unreadCount ? 'tag tag-strong' : 'tag'}>{unreadCount ? `${unreadCount} 条未读` : '全部已读'}</span>
      </div>
      {loading && !items.length ? <p>加载中…</p> : <>
        {!items.length && <Empty text="暂无站内通知。" />}
        {items.map(item => <div key={item.id} className="feedback-item">
          <b>
            {item.organizationName} · {item.departmentName}
            {!item.readAt && <span className="tag tag-strong">未读</span>}
          </b>
          <p>{item.message}</p>
          <small>{formatTime(item.createdAt)} · {item.readAt ? `已读于 ${formatTime(item.readAt)}` : '未读'}</small>
          {!item.readAt && <p>
            <button type="button" className="text-action" disabled={busyId !== null} onClick={() => void markRead(item)}>
              {busyId === item.id ? '处理中…' : '标记已读'}
            </button>
          </p>}
        </div>)}
        {hasMore && <button type="button" className="button ghost" disabled={loadingMore} onClick={() => void loadMore()}>
          {loadingMore ? '加载中…' : '加载更多'}
        </button>}
      </>}
    </section>
  </>;
}
