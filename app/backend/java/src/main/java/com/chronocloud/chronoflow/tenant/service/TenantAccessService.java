package com.chronocloud.chronoflow.tenant.service;

import com.chronocloud.chronoflow.tenant.repository.TenantAccessRepository;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@Service
public class TenantAccessService {
    private final TenantAccessRepository repository;
    public TenantAccessService(TenantAccessRepository repository) { this.repository=repository; }

    public long requireTenant(AdminPrincipal admin) {
        if(admin==null||!"tenant_admin".equals(admin.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅租户管理员可进入租户工作台");
        if(admin.tenantId()==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"租户管理员未绑定有效租户");
        var rows=repository.tenantState(admin.tenantId());
        if(rows.isEmpty()||rows.getFirst()[1]) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"租户管理员未绑定有效租户");
        if(rows.getFirst()[0]) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"租户已停用");
        return admin.tenantId();
    }

    /**
     * 租户写路径统一入口：先锁定租户行，再重新读取并校验状态与权限。
     * 并发停用租户时，等待锁的事务在获得锁后必然看到新的 disabled 状态并拒绝写入。
     */
    public long lockTenant(AdminPrincipal admin) {
        if(admin==null||!"tenant_admin".equals(admin.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅租户管理员可进入租户工作台");
        if(admin.tenantId()==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"租户管理员未绑定有效租户");
        if(repository.lockTenant(admin.tenantId())==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"租户管理员未绑定有效租户");
        return requireTenant(admin);
    }

    public boolean managesAll(long tenantId, AdminPrincipal admin) {
        requireTenant(admin);
        if (!java.util.Objects.equals(admin.tenantId(), tenantId)) return false;
        Long personId = repository.adminPerson(tenantId,admin.id());
        if (personId == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "当前账号没有租户人员权限记录");
        Integer tenantAdmin = repository.tenantAdminCount(tenantId,personId);
        if (tenantAdmin != null && tenantAdmin > 0) return true;
        Integer managerCount = repository.managerCount(tenantId,personId);
        if (managerCount == null || managerCount == 0) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "当前账号不是任何组织的负责人");
        return false;
    }

    public void requireTenantAdmin(long tenantId, AdminPrincipal admin) {
        if (!managesAll(tenantId, admin)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "仅租户管理员可执行此操作");
    }

    public java.util.Set<Long> managedOrganizations(long tenantId, AdminPrincipal admin) {
        requireTenant(admin);
        if (!java.util.Objects.equals(admin.tenantId(), tenantId))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "租户范围无效");
        if (managesAll(tenantId, admin)) return null;
        Long personId = repository.adminPerson(tenantId,admin.id());
        if (personId == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "当前账号没有租户人员权限记录");
        Integer tenantAdmin = repository.tenantAdminCount(tenantId,personId);
        if (tenantAdmin != null && tenantAdmin > 0) return null;
        return repository.managedOrganizations(tenantId,personId);
    }

    public Long requireOrganization(long tenantId,long organizationId) {
        var rows=repository.organization(tenantId,organizationId);
        if(rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"组织不存在");
        return rows.getFirst();
    }

    public void audit(AdminPrincipal admin,String action,String targetType,long targetId,long tenantId,String reason,Object detail) {
        try {
            String json=detail==null?null:new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(detail);
            Long person=repository.boundAdminPerson(tenantId,admin.id());
            Integer managers=person==null?0:repository.managerCount(tenantId,person);
            String actorKind=managers!=null&&managers>0?"person_manager":"tenant_admin";
            repository.audit(admin.id(),actorKind,tenantId,action,targetType,targetId,reason,json);
        } catch(Exception e) { throw new IllegalStateException("audit write failed",e); }
    }
}
