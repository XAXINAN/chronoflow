package com.chronocloud.chronoflow.tenant.service;

import com.chronocloud.chronoflow.tenant.repository.TenantOrganizationRepository;

import com.chronocloud.chronoflow.tenant.model.OrganizationRequests.CreateRequest;
import com.chronocloud.chronoflow.tenant.model.OrganizationRequests.PatchRequest;
import com.chronocloud.chronoflow.tenant.model.OrganizationRequests.StatusRequest;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@org.springframework.stereotype.Service
public class TenantOrganizationService {
    private final TenantOrganizationRepository repository; private final TenantAccessService access;
    public TenantOrganizationService(TenantOrganizationRepository repository,TenantAccessService access) { this.repository=repository; this.access=access; }

    public Map<String,Object> list(AdminPrincipal admin) {
        long tenant=access.requireTenant(admin);
        java.util.Set<Long> scope=access.managedOrganizations(tenant,admin);
        List<Map<String,Object>> items=repository.list(tenant);
        if(scope!=null) items=items.stream().filter(item->scope.contains((Long)item.get("id"))).toList();
        return Map.of("items",items,"scope",scope==null?"all":"managed");
    }

    @Transactional
    public Map<String,Object> create(CreateRequest body,AdminPrincipal admin) {
        long tenant=access.requireTenant(admin); access.requireTenantAdmin(tenant,admin); repository.lockTenant(tenant); String name=body.name().strip();
        requireUniqueName(tenant,name,null); Long parent=validateParent(tenant,body.parent_id());
        long id=repository.create(tenant,parent,name);
        Map<String,Object> detail=new LinkedHashMap<>(); detail.put("name",name); detail.put("parent_id",parent);
        access.audit(admin,"org.create","organization",id,tenant,null,detail);
        return repository.summary(tenant,id);
    }

    @Transactional
    public Map<String,Object> update(long orgId,PatchRequest body,AdminPrincipal admin) {
        long tenant=access.requireTenant(admin); access.requireTenantAdmin(tenant,admin); repository.lockTenant(tenant); var org=repository.find(tenant,orgId);
        if(body.name()!=null) {
            String name=body.name().strip(); requireUniqueName(tenant,name,orgId);
            if(!name.equals(org.name())) { repository.rename(orgId,name); access.audit(admin,"org.rename","organization",orgId,tenant,null,Map.of("from",org.name(),"to",name)); }
        }
        if(body.move()) {
            Long parent=validateParent(tenant,body.parent_id());
            if(parent!=null) {
                if(parent==orgId) throw bad("不能把组织移动到自身之下");
                if(repository.descendants(tenant,orgId).contains(parent)) throw bad("不能把组织移动到自己的下级组织里");
                if(org.disabled()) throw conflict("停用的组织不能挂到有效上级组织下，请先恢复该组织");
            }
            if(!java.util.Objects.equals(parent,org.parentId())) {
                repository.move(orgId,parent);
                Map<String,Object> detail=new LinkedHashMap<>(); detail.put("from_parent_id",org.parentId()); detail.put("to_parent_id",parent);
                access.audit(admin,"org.move","organization",orgId,tenant,null,detail);
            }
        }
        return repository.summary(tenant,orgId);
    }

    @Transactional
    public Map<String,Object> status(long orgId,StatusRequest body,AdminPrincipal admin) {
        long tenant=access.requireTenant(admin); access.requireTenantAdmin(tenant,admin); repository.lockTenant(tenant); var org=repository.find(tenant,orgId);
        if(body.disabled()&&!org.disabled()) {
            if(repository.hasChildrenOrMembers(orgId)) throw conflict("该组织仍有下级组织或成员，请先处理下级组织与成员归属");
        }
        if(!body.disabled()&&org.parentId()!=null) {
            Boolean parentDisabled=repository.disabled(tenant,org.parentId());
            if(Boolean.TRUE.equals(parentDisabled)) throw conflict("上级组织已停用，无法恢复该组织");
        }
        repository.changeStatus(orgId,body.disabled());
        access.audit(admin,"org.status_change","organization",orgId,tenant,body.reason(),Map.of("before",org.disabled(),"after",body.disabled()));
        return repository.summary(tenant,orgId);
    }

    private Long validateParent(long tenant,Long parentId) {
        if(parentId==null) return null;
        Boolean disabled=repository.disabled(tenant,parentId);
        if(disabled==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"上级组织不存在");
        if(disabled) throw conflict("上级组织已停用");
        return parentId;
    }
    private void requireUniqueName(long tenant,String name,Long exclude) {
        if(name.isBlank()) throw bad("组织名称不能为空");
        if(repository.nameExists(tenant,name,exclude)) throw conflict("该名称已存在，请换一个名称");
    }
    private ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,message); }
    private ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT,message); }
}
