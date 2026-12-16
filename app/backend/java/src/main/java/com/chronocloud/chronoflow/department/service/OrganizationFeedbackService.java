package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.*;
import com.chronocloud.chronoflow.department.model.DepartmentResponses;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
@Service
public class OrganizationFeedbackService {
    private final OrganizationFeedbackMapper feedback;
    private final TenantAdministratorMapper tenantAdministrators;
    private final DepartmentManagementMapper departments;
    private final DepartmentManagementService access;
    public OrganizationFeedbackService(OrganizationFeedbackMapper feedback,DepartmentManagementMapper departments,DepartmentManagementService access,TenantAdministratorMapper tenantAdministrators) { this.tenantAdministrators=tenantAdministrators;this.feedback=feedback;this.departments=departments;this.access=access; }
    @Transactional
    public long create(long user,long account,String message) {
        var first=feedback.ownedScope(user,account);
        if (first==null || departments.lockOrganization(first.tenantId())==null) throw missing();
        var scope=feedback.ownedScope(user,account);
        if (scope==null || scope.tenantId()!=first.tenantId()) throw missing();
        return feedback.create(scope.tenantId(),scope.departmentId(),account,user,message.strip());
    }
    public List<DepartmentResponses.Feedback> list(long user,long tenant) { return list(user,tenant,DepartmentPage.first()); }
    public List<DepartmentResponses.Feedback> list(long user,long tenant,DepartmentPage page) {
        var scope=departments.managedDepartments(user).stream().filter(d -> d.tenantId()==tenant).map(DepartmentManagementMapper.ManagedDepartment::id).collect(java.util.stream.Collectors.toSet());
        if (scope.isEmpty() && !tenantAdministrators.manages(user,tenant)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"没有该组织的管理权限");
        return feedback.list(tenant,user,page.before(),page.limit()).stream().map(OrganizationFeedbackService::out).toList();
    }
    @Transactional
    public void resolve(long user,long tenant,long id,String resolution) {
        if (departments.lockOrganization(tenant)==null) throw missing();
        var scope=feedback.lock(id);
        if (scope==null || scope.tenantId()!=tenant) throw missing();
        access.requireScope(user,tenant,scope.departmentId(),false);
        feedback.resolve(id,user,resolution.strip());
        departments.audit(user,null,tenant,scope.departmentId(),"feedback.resolve",id);
    }
    private static DepartmentResponses.Feedback out(OrganizationFeedbackMapper.Feedback f) {
        return new DepartmentResponses.Feedback(f.id(),f.tenantId(),f.departmentId(),f.departmentName(),f.personnelNumber(),
                f.message(),f.status(),f.resolution(),f.createdAt(),f.resolvedAt());
    }
    private ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND,"反馈或部门身份不可用"); }
}
