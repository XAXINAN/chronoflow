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
    private final DepartmentTreeMapper tree; private final DepartmentManagementMapper departments; private final DepartmentManagementService access; private final ObjectMapper json;
    public DepartmentTreeService(DepartmentTreeMapper tree,DepartmentManagementMapper departments,DepartmentManagementService access,ObjectMapper json){this.tree=tree;this.departments=departments;this.access=access;this.json=json;}
    @Transactional
    public void move(long user,long tenant,long id,long parent,boolean confirmed) {
        if(!confirmed)throw bad("请确认调整部门层级");
        lockTenant(tenant);var target=tree.lock(tenant,id);if(target==null)throw missing();
        if(target.parentId()==null)throw conflict("一级部门不能移动");
        if(tree.lock(tenant,parent)==null)throw missing();
        access.requireScope(user,tenant,id,true);access.requireScope(user,tenant,parent,true);
        if(tree.isDescendant(tenant,id,parent))throw conflict("不能移动到本部门或其下级部门");
        if(target.parentId()==parent)return;
        tree.move(tenant,id,parent);
        tree.audit(user,tenant,id,"department.move",id,detail(Map.of("from_parent_id",target.parentId(),"to_parent_id",parent)));
    }
    @Transactional
    public void delete(long user,long tenant,long id,boolean confirmed) {
        if(!confirmed)throw bad("请确认删除部门");
        lockTenant(tenant);var target=tree.lock(tenant,id);if(target==null)throw missing();
        if(target.parentId()==null)throw conflict("一级部门不能删除，请联系平台管理员注销组织");
        access.requireScope(user,tenant,id,true);
        if(tree.hasChildren(tenant,id))throw conflict("请先处理下级部门");
        tree.hideExclusiveContent(tenant,id);
        tree.removeAudiences(tenant,id);
        tree.revokeAccounts(tenant,id);
        tree.delete(tenant,id);
        tree.audit(user,tenant,id,"department.delete",id,detail(Map.of("name",target.name(),"parent_id",target.parentId())));
    }
    private void lockTenant(long tenant){if(departments.lockOrganization(tenant)==null)throw missing();}
    private String detail(Object value){try{return json.writeValueAsString(value);}catch(Exception ex){throw new IllegalStateException(ex);}}
    private ResponseStatusException missing(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"组织或部门不可用");}
    private ResponseStatusException conflict(String text){return new ResponseStatusException(HttpStatus.CONFLICT,text);}
    private ResponseStatusException bad(String text){return new ResponseStatusException(HttpStatus.BAD_REQUEST,text);}
}
