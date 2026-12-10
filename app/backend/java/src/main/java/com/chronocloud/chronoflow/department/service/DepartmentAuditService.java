package com.chronocloud.chronoflow.department.service;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.department.mapper.*;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
@Service
public class DepartmentAuditService {
    private final DepartmentAuditMapper audits;private final DepartmentManagementMapper departments;private final PlatformRecoveryMapper platform;
    public DepartmentAuditService(DepartmentAuditMapper audits,DepartmentManagementMapper departments,PlatformRecoveryMapper platform){this.audits=audits;this.departments=departments;this.platform=platform;}
    public List<DepartmentAuditMapper.Audit> forManager(long user,long tenant){return forManager(user,tenant,DepartmentPage.first());}
    public List<DepartmentAuditMapper.Audit> forManager(long user,long tenant,DepartmentPage page){
        var scope=departments.managedDepartments(user).stream().filter(d->d.tenantId()==tenant).map(DepartmentManagementMapper.ManagedDepartment::id).collect(java.util.stream.Collectors.toSet());
        if(scope.isEmpty())throw new ResponseStatusException(HttpStatus.FORBIDDEN,"没有该组织的管理权限");
        return audits.forManager(tenant,user,page.before(),page.limit());
    }
    public List<DepartmentAuditMapper.Audit> forPlatform(AdminPrincipal admin,String code){return forPlatform(admin,code,DepartmentPage.first());}
    public List<DepartmentAuditMapper.Audit> forPlatform(AdminPrincipal admin,String code,DepartmentPage page){
        if(admin==null || !"super_admin".equals(admin.role()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可查看");
        var id=platform.tenantId(code.strip().toUpperCase(java.util.Locale.ROOT));if(id==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"组织不存在");
        return audits.list(id,page.before(),page.limit());
    }
}
