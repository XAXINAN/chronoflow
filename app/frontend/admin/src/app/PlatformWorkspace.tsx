import { useState } from 'react';
import { BookOpen, ScrollText, ShieldCheck, Users } from 'lucide-react';
import type { AdminMe } from '../shared/models/api';
import { WorkspaceShell } from '../shared/components/shell';
import { Admins } from '../features/administrators/Admins';
import { Tenants } from '../features/tenants/Tenants';
import { Accounts } from '../features/accounts/Accounts';
import { Audit } from '../features/audit/Audit';

type Section = 'accounts' | 'admins' | 'audit' | 'organizations';

export function PlatformWorkspace({ token, me, onLogout }: { token: string; me: AdminMe; onLogout: () => void }) {
  const [section, setSection] = useState<Section>('organizations');
  return (
    <WorkspaceShell
      title={section === 'organizations' ? '租户管理' : section === 'accounts' ? '个人账户' : section === 'admins' ? '管理员管理' : '审计记录'}
      workspaceLabel="平台工作台"
      username={me.username}
      roleLabel="平台管理员"
      nav={[
        { id: 'organizations', label: '租户管理', icon: <BookOpen size={18} /> },
        { id: 'accounts', label: '个人账户', icon: <Users size={18} /> },
        { id: 'admins', label: '管理员管理', icon: <ShieldCheck size={18} /> },
        { id: 'audit', label: '审计记录', icon: <ScrollText size={18} /> },
      ]}
      active={section}
      onNavigate={id => setSection(id as Section)}
      onLogout={onLogout}
    >
      {section === 'organizations' && <Tenants token={token} />}
      {section === 'accounts' && <Accounts token={token} />}
      {section === 'admins' && <Admins me={me} />}
      {section === 'audit' && <Audit token={token} />}
    </WorkspaceShell>
  );
}
