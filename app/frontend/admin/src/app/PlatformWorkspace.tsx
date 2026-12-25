import { useState, type ReactNode } from 'react';
import { Package, ScrollText, ShieldCheck, Users } from 'lucide-react';
import type { AdminMe } from '../shared/models/api';
import { WorkspaceShell } from '../shared/components/shell';
import { canAccessSection, type PlatformSection } from '../shared/domain/permissions';
import { roleLabel } from '../shared/domain/presentation';
import { Admins } from '../features/administrators/Admins';
import { Accounts } from '../features/accounts/Accounts';
import { Audit } from '../features/audit/Audit';
import { Announcements } from '../features/announcements/Announcements';
import { AppVersions } from '../features/announcements/AppVersions';

type SectionDefinition = { id: PlatformSection; label: string; icon: ReactNode };

const SECTIONS: readonly SectionDefinition[] = [
  { id: 'accounts', label: '个人账户', icon: <Users size={18} /> },
  { id: 'admins', label: '管理员管理', icon: <ShieldCheck size={18} /> },
  { id: 'audit', label: '审计记录', icon: <ScrollText size={18} /> },
  { id: 'announcements', label: '应用公告', icon: <ScrollText size={18} /> },
  { id: 'app_versions', label: '版本管理', icon: <Package size={18} /> },
];

export function PlatformWorkspace({ me, onLogout }: { me: AdminMe; onLogout: () => void }) {
  const sections = SECTIONS.filter(section => canAccessSection(me.role, section.id));
  const [requested, setRequested] = useState<PlatformSection>('accounts');
  const active = sections.find(section => section.id === requested) ?? sections[0];
  if (!active) return null;
  return (
    <WorkspaceShell
      title={active.label}
      workspaceLabel="平台工作台"
      username={me.username}
      roleLabel={roleLabel(me.role)}
      nav={sections.map(section => ({ id: section.id, label: section.label, icon: section.icon }))}
      active={active.id}
      onNavigate={id => {
        const next = sections.find(section => section.id === id);
        if (next) setRequested(next.id);
      }}
      onLogout={onLogout}
    >
      {active.id === 'accounts' && <Accounts />}
      {active.id === 'admins' && <Admins me={me} />}
      {active.id === 'audit' && <Audit />}
      {active.id === 'announcements' && <Announcements />}
      {active.id === 'app_versions' && <AppVersions />}
    </WorkspaceShell>
  );
}
