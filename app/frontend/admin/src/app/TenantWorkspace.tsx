import { useState } from 'react';
import { FolderTree, Inbox, Upload, Users } from 'lucide-react';
import { usePendingRequests } from '../features/requests/usePendingRequests';
import type { AdminMe } from '../shared/models/api';
import { WorkspaceShell } from '../shared/components/shell';
import { Organizations } from '../features/organizations/Organizations';
import { Persons } from '../features/persons/Persons';
import { ImportPanel } from '../features/persons/ImportPanel';
import { Requests } from '../features/requests/Requests';

type Section = 'orgs' | 'persons' | 'import' | 'requests';


export function TenantWorkspace({ token, me, onLogout }: { token: string; me: AdminMe; onLogout: () => void }) {
  const [section, setSection] = useState<Section>('orgs');
  const { pending, setPending } = usePendingRequests(token);
  const label = me.tenant ? `${me.tenant.name} · ${me.tenant.code}` : '租户工作台';
  return (
    <WorkspaceShell
      title={section === 'orgs' ? '组织架构' : section === 'persons' ? '人员名单' : section === 'import' ? '批量导入' : '绑定审核'}
      workspaceLabel={label}
      username={me.username}
      roleLabel="租户管理员"
      nav={[
        { id: 'orgs', label: '组织架构', icon: <FolderTree size={18} /> },
        { id: 'persons', label: '人员名单', icon: <Users size={18} /> },
        { id: 'import', label: '批量导入', icon: <Upload size={18} /> },
        { id: 'requests', label: '绑定审核', icon: <Inbox size={18} />, badge: pending },
      ]}
      active={section}
      onNavigate={id => setSection(id as Section)}
      onLogout={onLogout}
    >
      {section === 'orgs' && <Organizations token={token} />}
      {section === 'persons' && <Persons token={token} />}
      {section === 'import' && <ImportPanel token={token} />}
      {section === 'requests' && <Requests token={token} onCount={setPending} />}
    </WorkspaceShell>
  );
}
