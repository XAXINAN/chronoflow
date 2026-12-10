import { type ReactNode } from 'react';
import { AlertTriangle, LogOut, ShieldCheck } from 'lucide-react';

export type NavItem = { id: string; label: string; icon: ReactNode; badge?: number };

type Props = {
  title: string;
  workspaceLabel: string;
  username: string;
  roleLabel: string;
  nav: NavItem[];
  active: string;
  onNavigate: (id: string) => void;
  onLogout: () => void;
  children: ReactNode;
};

export function WorkspaceShell({ title, workspaceLabel, username, roleLabel, nav, active, onNavigate, onLogout, children }: Props) {
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="工作台导航">
        <div className="side-brand">
          <img className="brand-mark small" src={`${import.meta.env.BASE_URL}chronoflow-icon.png`} alt="" />
          <div><b>时纪流</b><span>{workspaceLabel}</span></div>
        </div>
        <nav aria-label="管理功能">
          <div className="side-label">管理</div>
          {nav.map(item => (
            <button
              key={item.id}
              className={`side-link ${active === item.id ? 'active' : ''}`}
              aria-current={active === item.id ? 'page' : undefined}
              title={item.label}
              onClick={() => onNavigate(item.id)}
            >
              {item.icon}
              <span className="side-link-label">{item.label}</span>
              {!!item.badge && <span className="side-badge" aria-label={`${item.badge} 条待处理`}>{item.badge}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="side-link logout" onClick={onLogout}><LogOut size={17} /> <span className="side-link-label">退出登录</span></button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <nav className="crumb" aria-label="面包屑"><ol><li>{workspaceLabel}</li><li aria-current="page">{title}</li></ol></nav>
          <div className="top-right">
            <div className="admin-avatar" aria-hidden="true">{username.slice(0, 1).toUpperCase()}</div>
            <div><b>{username}</b><small>{roleLabel}</small></div>
          </div>
        </header>
        <div className="page-content">
          <div className="page-heading">
            <div>
              <h1>{title}</h1>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export function Metric({ label, value, trend }: { label: string; value: ReactNode; trend?: string }) {
  return (
    <div className="metric-card">
      <span className="metric-icon green"><ShieldCheck size={17} /></span>
      <div><small>{label}</small><b>{value}</b></div>
      {trend && <span className="metric-trend">{trend}</span>}
    </div>
  );
}

export function ErrorBar({ message, onClose, onRetry }: { message: string; onClose: () => void; onRetry?: () => void }) {
  if (!message) return null;
  return <div className="alert" role="alert">
    <span>{message}</span>
    <span className="alert-actions">
      {onRetry && <button type="button" className="alert-retry" onClick={onRetry}>重试</button>}
      <button type="button" aria-label="关闭提示" onClick={onClose}>×</button>
    </span>
  </div>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}

/**
 * 区分「加载失败」与「确实为空」。
 * 此前请求失败时 `items` 保持 []，页面会同时显示错误条和"没有数据"，误导运营。
 */
export function EmptyOrError({ error, empty, emptyText, children }: {
  error: string;
  empty: boolean;
  emptyText: string;
  children: ReactNode;
}) {
  if (error && empty) {
    return <div className="empty-state error-state" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <span>数据加载失败，请稍后重试。</span>
    </div>;
  }
  if (empty) return <Empty text={emptyText} />;
  return <>{children}</>;
}

export function StatusPill({ disabled, onText = '正常', offText = '已停用' }: { disabled: boolean; onText?: string; offText?: string }) {
  return <span className={`status ${disabled ? 'disabled' : ''}`}><i aria-hidden="true" />{disabled ? offText : onText}</span>;
}

/** 骨架屏行，替代整表卸载造成的布局跳动。 */
export function SkeletonRows({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return <div className="skeleton-table" aria-busy="true" aria-label="加载中">
    {Array.from({ length: rows }).map((_, rowIndex) => (
      <div className="skeleton-row" key={rowIndex}>
        {Array.from({ length: cols }).map((__, colIndex) => <span className="skeleton-cell" key={colIndex} />)}
      </div>
    ))}
  </div>;
}

export function Pagination({ page, total, pageSize, onChange, unit = '条' }: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
  unit?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  return <nav className="pagination" aria-label="分页">
    <span>共 {total} {unit} · 第 {page} / {pages} 页</span>
    <button type="button" className="button ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</button>
    <button type="button" className="button ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>下一页</button>
  </nav>;
}
