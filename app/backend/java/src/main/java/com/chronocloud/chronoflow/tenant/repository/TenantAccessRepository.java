package com.chronocloud.chronoflow.tenant.repository;

import com.chronocloud.chronoflow.tenant.mapper.TenantAccessMapper;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Repository;

@Repository
public class TenantAccessRepository {
    private final TenantAccessMapper mapper;
    public TenantAccessRepository(TenantAccessMapper mapper) { this.mapper = mapper; }
    public List<boolean[]> tenantState(long tenant) { return mapper.tenantState(tenant).stream().map(s -> new boolean[]{s.disabled(), s.legacy()}).toList(); }
    public Long lockTenant(long tenant) { return mapper.lockTenant(tenant); }
    public Long adminPerson(long tenant, long admin) { return mapper.adminPerson(tenant, admin); }
    public Long boundAdminPerson(long tenant, long admin) { return mapper.boundAdminPerson(tenant, admin); }
    public int tenantAdminCount(long tenant, long person) { return mapper.tenantAdminCount(tenant, person); }
    public int managerCount(long tenant, long person) { return mapper.managerCount(tenant, person); }
    public Set<Long> managedOrganizations(long tenant, long person) { return new HashSet<>(mapper.managedOrganizations(tenant, person)); }
    public List<Long> organization(long tenant, long id) { return mapper.organization(tenant, id); }
    public void audit(long admin, String actorKind, long tenant, String action, String targetType, long targetId, String reason, String detail) {
        mapper.audit(admin, actorKind, tenant, action, targetType, Long.toString(targetId), reason, detail);
    }
}
