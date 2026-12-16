package com.chronocloud.chronoflow.department.service;
import com.chronocloud.chronoflow.department.mapper.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
@Service
public class DepartmentTreeService {
    private final TenantAdministratorMapper tenantAdministrators; private final DepartmentTreeMapper tree; private final DepartmentManagementMapper departments; private final DepartmentManagementService access; private final ObjectMapper json;
    public DepartmentTreeService(DepartmentTreeMapper tree,DepartmentManagementMapper departments,DepartmentManagementService access,ObjectMapper json,TenantAdministratorMapper tenantAdministrators){this.tenantAdministrators=tenantAdministrators;this.tree=tree;this.departments=departments;this.access=access;this.json=json;}
    @Transactional
    public void move(long user,long tenant,long id,Long parent,boolean confirmed) {
        if(!confirmed)throw bad("请确认调整部门层级");
        lockTenant(tenant);var target=tree.lock(tenant,id);if(target==null)throw missing();
        access.requireScope(user,tenant,id,true);
        if((target.parentId()==null || parent==null) && !tenantAdministrators.manages(user,tenant))throw conflict("只有租户管理员可以调整一级部门");
        if(parent!=null && tree.lock(tenant,parent)==null)throw missing();
        if(parent!=null) access.requireScope(user,tenant,parent,true);
        if(parent!=null && tree.isDescendant(tenant,id,parent))throw conflict("不能移动到本部门或其下级部门");
        if(java.util.Objects.equals(target.parentId(),parent))return;
        tree.move(tenant,id,parent);
        tree.audit(user,tenant,id,"department.move",id,detail(detailMap("from_parent_id",target.parentId(),"to_parent_id",parent)));
    }
    @Transactional
    public void delete(long user,long tenant,long id,boolean confirmed) {
        if(!confirmed)throw bad("请确认删除部门");
        lockTenant(tenant);var target=tree.lock(tenant,id);if(target==null)throw missing();
        access.requireScope(user,tenant,id,true);
        if(target.parentId()==null && !tenantAdministrators.manages(user,tenant))throw conflict("只有租户管理员可以删除一级部门");
        if(tree.hasChildren(tenant,id))throw conflict("请先处理下级部门");
        tree.hideExclusiveContent(tenant,id);
        tree.removeAudiences(tenant,id);
        tree.revokeAccounts(tenant,id);
        tree.delete(tenant,id);
        tree.audit(user,tenant,id,"department.delete",id,detail(detailMap("name",target.name(),"parent_id",target.parentId())));
    }
    private void lockTenant(long tenant){if(departments.lockOrganization(tenant)==null)throw missing();}
    private Map<String,Object> detailMap(String first,Object firstValue,String second,Object secondValue){var values=new java.util.LinkedHashMap<String,Object>();values.put(first,firstValue);values.put(second,secondValue);return values;}
    private String detail(Object value){try{return json.writeValueAsString(value);}catch(Exception ex){throw new IllegalStateException(ex);}}
    private ResponseStatusException missing(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"组织或部门不可用");}
    private ResponseStatusException conflict(String text){return new ResponseStatusException(HttpStatus.CONFLICT,text);}
    private ResponseStatusException bad(String text){return new ResponseStatusException(HttpStatus.BAD_REQUEST,text);}
}
