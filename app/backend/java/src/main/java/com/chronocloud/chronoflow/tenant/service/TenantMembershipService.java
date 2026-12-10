package com.chronocloud.chronoflow.tenant.service;

import com.chronocloud.chronoflow.tenant.repository.TenantMembershipRepository;
import com.chronocloud.chronoflow.tenant.repository.TenantPersonRepository;

import com.chronocloud.chronoflow.tenant.model.MembershipRequests.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;

@org.springframework.stereotype.Service
public class TenantMembershipService {
    private final TenantMembershipRepository repository; private final TenantAccessService access; private final TenantPersonRepository persons;
    public TenantMembershipService(TenantMembershipRepository repository,TenantAccessService access,TenantPersonRepository persons){this.repository=repository;this.access=access;this.persons=persons;}

    /**
     * 成员列表：授权范围、计数与分页都在 SQL 内完成，不再读取整个租户后在内存过滤。
     * 租户管理员（scope=null）与组织负责人使用同一查询，仅授权条件不同。
     */
    public Map<String,Object> list(Long organization_id,Long person_id,String role,int page,int size,AdminPrincipal admin){
        long tenant=access.requireTenant(admin);Set<Long> scope=access.managedOrganizations(tenant,admin);
        if(page<1||size<1)throw bad("分页参数无效");
        if(!List.of("all","member","manager").contains(role))throw bad("成员角色无效");
        if(organization_id!=null){access.requireOrganization(tenant,organization_id);if(scope!=null&&!scope.contains(organization_id))throw notFound("组织不存在或不在管理范围内");}
        int limit=Math.min(size,200);
        int total=repository.listCount(tenant,organization_id,person_id,role,scope);
        List<Map<String,Object>> items=repository.list(tenant,organization_id,person_id,role,scope,limit,(page-1L)*limit);
        return Map.of("items",items,"total",total,"scope",scope==null?"all":"managed");
    }

    @Transactional
    public Map<String,Object> add(MembershipRequest body,AdminPrincipal admin){
        long tenant=access.lockTenant(admin);
        requirePersonWritable(tenant,body.person_id(),admin);
        access.requireOrganization(tenant,body.organization_id());
        Set<Long>scope=access.managedOrganizations(tenant,admin);
        if(scope!=null&&!scope.contains(body.organization_id()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"只能把人员分配到你有管理权限的组织");
        Boolean disabled=repository.organizationDisabled(body.organization_id());
        if(Boolean.TRUE.equals(disabled))throw conflict("组织已停用，不能继续分配人员");
        if("manager".equals(body.role())&&!access.managesAll(tenant,admin))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅租户管理员可任命组织负责人");
        Integer n=repository.membershipCount(body.organization_id(),body.person_id());
        if(n!=null&&n>0)throw conflict("该人员已在这个组织中");
        long id;try{id=repository.add(tenant,body.organization_id(),body.person_id(),body.role());}catch(org.springframework.dao.DataIntegrityViolationException e){throw conflict("该人员已在这个组织中");}
        access.audit(admin,"membership.add","membership",id,tenant,null,Map.of("person_id",body.person_id(),"organization_id",body.organization_id(),"role",body.role()));
        return Map.of("id",id,"organization_id",body.organization_id(),"role",body.role());
    }

    @Transactional
    public Map<String,Object> update(long membershipId,MembershipPatchRequest body,AdminPrincipal admin){
        long tenant=access.lockTenant(admin);
        var rows=repository.lockMembership(membershipId,tenant);
        if(rows.isEmpty())throw notFound("成员记录不存在");
        Object[]r=rows.getFirst();long person=(Long)r[0],org=(Long)r[1];
        requirePersonWritable(tenant,person,admin);
        Set<Long>scope=access.managedOrganizations(tenant,admin);
        if(scope!=null&&!scope.contains(org))throw notFound("组织不存在或不在管理范围内");
        if("manager".equals(body.role())&&!access.managesAll(tenant,admin))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅租户管理员可任命组织负责人");
        Long own=adminPerson(tenant,admin);
        if(scope!=null&&own!=null&&own==person)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"不能修改自己的成员角色");
        String before=(String)r[2];repository.changeRole(membershipId,body.role());
        access.audit(admin,"membership.role_change","membership",membershipId,tenant,null,Map.of("person_id",person,"organization_id",org,"from",before,"to",body.role()));
        return Map.of("id",membershipId,"role",body.role());
    }

    @Transactional
    public Map<String,Boolean> remove(long membershipId,AdminPrincipal admin){
        long tenant=access.lockTenant(admin);
        var rows=repository.lockMembershipForDelete(membershipId,tenant);
        if(rows.isEmpty())throw notFound("成员记录不存在");
        long[]r=rows.getFirst();
        requirePersonWritable(tenant,r[0],admin);
        Set<Long>scope=access.managedOrganizations(tenant,admin);
        if(scope!=null&&!scope.contains(r[1]))throw notFound("组织不存在或不在管理范围内");
        Long own=adminPerson(tenant,admin);
        if(own!=null&&own==r[0])throw conflict("不能把自己移出组织");
        repository.remove(membershipId);
        access.audit(admin,"membership.remove","membership",membershipId,tenant,null,Map.of("person_id",r[0],"organization_id",r[1]));
        return Map.of("removed",true);
    }

    /**
     * 绑定申请队列：待审核队列只返回范围内可审核的申请（申请人全部组织都在范围内），
     * 历史状态按可见规则返回，从而与审核操作的授权判断保持一致。
     */
    public Map<String,Object> requests(String status,int page,int size,AdminPrincipal admin){
        long tenant=access.requireTenant(admin);
        if(!List.of("pending","approved","rejected","withdrawn","all").contains(status))throw bad("申请状态无效");
        if(page<1||size<1)throw bad("分页参数无效");
        Set<Long>scope=access.managedOrganizations(tenant,admin);
        int limit=Math.min(size,200);
        Map<String,Object> pageOut=repository.requests(tenant,status,scope,limit,(page-1L)*limit);
        return Map.of("items",pageOut.get("items"),"total",pageOut.get("total"),"scope",scope==null?"all":"managed");
    }

    @Transactional
    public Map<String,Object> approve(long requestId,ReviewRequest body,AdminPrincipal admin){return review(requestId,body,admin,true);}
    @Transactional
    public Map<String,Object> reject(long requestId,ReviewRequest body,AdminPrincipal admin){return review(requestId,body,admin,false);}
    private Map<String,Object> review(long id,ReviewRequest body,AdminPrincipal admin,boolean approve){
        long tenant=access.lockTenant(admin);
        var rows=repository.lockRequest(id,tenant);
        if(rows.isEmpty())throw notFound("申请不存在或不在管理范围内");
        Object[]r=rows.getFirst();long person=(Long)r[0],user=(Long)r[1];
        Set<Long>reviewScope=access.managedOrganizations(tenant,admin);
        if(!persons.personWritable(tenant,person,reviewScope,adminPerson(tenant,admin)))throw notFound("申请不存在或不在管理范围内");
        if(!"pending".equals(r[2]))throw conflict("该申请已处理");
        if(approve){
            Integer userExists=(repository.lockUser(user)?1:null);
            if(userExists==null)throw conflict("申请数据不完整，无法通过");
            var people=repository.lockPerson(person,tenant);
            if(people.isEmpty())throw conflict("申请数据不完整，无法通过");
            if((Boolean)people.getFirst()[0])throw conflict("名单记录已停用，请先恢复后再审核");
            if(people.getFirst()[1]!=null)throw conflict("该名单记录已绑定其他账号");
            Integer bound=repository.bindingCount(tenant,user);
            if(bound!=null&&bound>0)throw conflict("该账号在本租户已有绑定的名单记录");
            int updated=repository.bind(person,user);
            if(updated!=1)throw conflict("该名单记录已绑定其他账号");
        }
        String status=approve?"approved":"rejected";
        repository.finishReview(id,status,admin.id(),body==null?null:body.note());
        access.audit(admin,approve?"join.approve":"join.reject","join_request",id,tenant,approve?null:body==null?null:body.note(),Map.of("person_id",person,"user_id",user));
        Set<Long>scope=access.managedOrganizations(tenant,admin);
        return repository.request(id,tenant,scope);
    }

    /** 写入规则：人员全部组织都在管理范围内（或无组织归属、或为管理员本人）。 */
    private void requirePersonWritable(long tenant,long person,AdminPrincipal admin){
        Set<Long>scope=access.managedOrganizations(tenant,admin);
        Long own=adminPerson(tenant,admin);
        if(!persons.personWritable(tenant,person,scope,own)){
            if(persons.membershipCount(person)==0)throw notFound("人员不存在");
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该人员不在你的管理范围内");
        }
    }
    private Long adminPerson(long tenant,AdminPrincipal admin){return persons.adminPerson(tenant,admin.id());}
    private ResponseStatusException bad(String s){return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,s);}private ResponseStatusException conflict(String s){return new ResponseStatusException(HttpStatus.CONFLICT,s);}private ResponseStatusException notFound(String s){return new ResponseStatusException(HttpStatus.NOT_FOUND,s);}
}
