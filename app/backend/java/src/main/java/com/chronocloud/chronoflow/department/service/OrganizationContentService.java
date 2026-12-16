package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import com.chronocloud.chronoflow.department.mapper.OrganizationContentMapper;
import com.chronocloud.chronoflow.department.model.DepartmentResponses;
import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class OrganizationContentService {
    private final OrganizationContentMapper content;
    private final com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators;
    private final DepartmentManagementMapper departments;
    private final DepartmentManagementService access;
    public OrganizationContentService(OrganizationContentMapper content,DepartmentManagementMapper departments,DepartmentManagementService access,com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators) {
        this.tenantAdministrators=tenantAdministrators;
        this.content=content; this.departments=departments; this.access=access;
    }
    public record Draft(String kind,String title,String notes,OffsetDateTime scheduledAt,List<Long> departmentIds) {}
    @Transactional
    public long create(long user,long tenant,Draft draft) {
        var ids=validate(draft);
        lockTenant(tenant);
        authorize(user,tenant,ids);
        long id=content.create(tenant,draft.kind(),draft.title().strip(),draft.notes(),draft.scheduledAt(),user);
        ids.forEach(department -> content.addAudience(tenant,id,department));
        departments.audit(user,null,tenant,ids.getFirst(),"content.create",id);
        return id;
    }
    @Transactional
    public void update(long user,long tenant,long id,Draft draft) {
        var ids=validate(draft);
        lockTenant(tenant);
        var existing=content.lock(tenant,id);
        if (existing==null) throw notFound();
        if (!existing.kind().equals(draft.kind())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"不能更改内容类型");
        authorize(user,tenant,content.audience(tenant,id));
        authorize(user,tenant,ids);
        content.update(id,draft.kind(),draft.title().strip(),draft.notes(),draft.scheduledAt());
        content.clearAudience(id);
        ids.forEach(department -> content.addAudience(tenant,id,department));
        departments.audit(user,null,tenant,ids.getFirst(),"content.update",id);
    }
    @Transactional
    public void delete(long user,long tenant,long id) {
        lockTenant(tenant);
        if (content.lock(tenant,id)==null) throw notFound();
        var ids=content.audience(tenant,id);
        authorize(user,tenant,ids);
        content.delete(id);
        departments.audit(user,null,tenant,ids.getFirst(),"content.delete",id);
    }
    public List<DepartmentResponses.Managed> managed(long user,long tenant) { return managed(user,tenant,DepartmentPage.first()); }
    public List<DepartmentResponses.Managed> managed(long user,long tenant,DepartmentPage page) {
        var scope=departments.managedDepartments(user).stream().filter(d -> d.tenantId()==tenant).map(DepartmentManagementMapper.ManagedDepartment::id).collect(java.util.stream.Collectors.toSet());
        if (scope.isEmpty() && !tenantAdministrators.manages(user,tenant)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"没有该组织的管理权限");
        List<DepartmentResponses.Managed> result=new ArrayList<>();
        for (var row:content.byScope(tenant,user,page.before(),page.limit())) {
            var ids=content.audience(tenant,row.id());
            result.add(new DepartmentResponses.Managed(contentOut(row),ids));
        }
        return result;
    }
    public List<DepartmentResponses.VisibleContent> visible(long user) { return visible(user,DepartmentPage.first()); }
    public List<DepartmentResponses.VisibleContent> visible(long user,DepartmentPage page) {
        return content.visible(user,page.before(),page.limit()).stream().map(OrganizationContentService::visibleOut).toList();
    }
    @Transactional
    public void completion(long user,long id,boolean complete) {
        Long tenant=content.tenantForContent(id);
        if (tenant==null) throw notFound();
        lockTenant(tenant);
        if (!content.canComplete(user,id)) throw notFound();
        if (complete) content.complete(id,user); else content.uncomplete(id,user);
    }
    private static DepartmentResponses.Content contentOut(OrganizationContentMapper.Content row) {
        return new DepartmentResponses.Content(row.id(),row.tenantId(),row.kind(),row.title(),row.notes(),row.scheduledAt(),row.createdAt(),row.updatedAt());
    }
    private static DepartmentResponses.VisibleContent visibleOut(OrganizationContentMapper.VisibleContent row) {
        return new DepartmentResponses.VisibleContent(row.id(),row.tenantId(),row.organizationName(),row.kind(),row.title(),row.notes(),row.scheduledAt(),row.createdAt(),row.updatedAt(),row.completed());
    }
    private List<Long> validate(Draft draft) {
        if (draft==null || !List.of("event","todo").contains(draft.kind()) || draft.title()==null || draft.title().isBlank() || draft.title().strip().length()>300 || (draft.notes()!=null && draft.notes().length()>10000) || ("event".equals(draft.kind()) && draft.scheduledAt()==null))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"内容信息无效");
        if (draft.departmentIds()==null || draft.departmentIds().isEmpty() || draft.departmentIds().size()>200 || draft.departmentIds().stream().anyMatch(id -> id==null || id<=0))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请选择可见部门");
        return draft.departmentIds().stream().distinct().sorted().toList();
    }
    private void authorize(long user,long tenant,List<Long> ids) {
        if (ids.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT,"内容缺少可见范围");
        for (long department:ids) access.requireScope(user,tenant,department,false);
    }
    private void lockTenant(long tenant) { if (departments.lockOrganization(tenant)==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"组织不可用"); }
    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND,"内容不存在或不可访问"); }
}
