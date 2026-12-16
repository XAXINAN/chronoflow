package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.mapper.DepartmentAuditMapper;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import com.chronocloud.chronoflow.department.mapper.PlatformRecoveryMapper;
import com.chronocloud.chronoflow.department.model.DepartmentResponses;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentAuditService {
    private final com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators;private final DepartmentAuditMapper audits;private final DepartmentManagementMapper departments;private final PlatformRecoveryMapper platform;
    public DepartmentAuditService(DepartmentAuditMapper audits,DepartmentManagementMapper departments,PlatformRecoveryMapper platform,com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators){this.tenantAdministrators=tenantAdministrators;this.audits=audits;this.departments=departments;this.platform=platform;}
    public List<DepartmentResponses.Audit> forManager(long user,long tenant){return forManager(user,tenant,DepartmentPage.first());}
    public List<DepartmentResponses.Audit> forManager(long user,long tenant,DepartmentPage page){
        var scope=departments.managedDepartments(user).stream().filter(d->d.tenantId()==tenant).map(DepartmentManagementMapper.ManagedDepartment::id).collect(java.util.stream.Collectors.toSet());
        if(scope.isEmpty() && !tenantAdministrators.manages(user,tenant))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"没有该组织的管理权限");
        return audits.forManager(tenant,user,page.before(),page.limit()).stream().map(DepartmentAuditService::out).toList();
    }
    public List<DepartmentResponses.Audit> forPlatform(AdminPrincipal admin,String code){return forPlatform(admin,code,DepartmentPage.first());}
    public List<DepartmentResponses.Audit> forPlatform(AdminPrincipal admin,String code,DepartmentPage page){
        if(admin==null || !"super_admin".equals(admin.role()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可查看");
        var id=platform.tenantId(code.strip().toUpperCase(java.util.Locale.ROOT));if(id==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"组织不存在");
        return audits.list(id,page.before(),page.limit()).stream().map(DepartmentAuditService::out).toList();
    }
    private static DepartmentResponses.Audit out(DepartmentAuditMapper.Audit a) {
        return new DepartmentResponses.Audit(a.id(),a.actorUserId(),a.actorAdminId(),a.departmentId(),a.departmentName(),
                a.action(),a.targetId(),a.result(),a.detail(),a.createdAt());
    }
}
