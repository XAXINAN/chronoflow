package com.chronocloud.chronoflow.tenant.service;

import com.chronocloud.chronoflow.tenant.repository.TenantMembershipRepository;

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
    private final TenantMembershipRepository repository; private final TenantAccessService access;
    public TenantMembershipService(TenantMembershipRepository repository,TenantAccessService access){this.repository=repository;this.access=access;}

    
    public Map<String,Object> list(Long organization_id,Long person_id,
            String role,AdminPrincipal admin){
        long tenant=access.requireTenant(admin);Set<Long> scope=access.managedOrganizations(tenant,admin);
        if(!List.of("all","member","manager").contains(role))throw bad("成员角色无效");
        if(organization_id!=null){access.requireOrganization(tenant,organization_id);if(scope!=null&&!scope.contains(organization_id))throw notFound("组织不存在或不在管理范围内");}
        List<Map<String,Object>> items=repository.list(tenant,organization_id,person_id,role);
        if(scope!=null)items=items.stream().filter(m->scope.contains((Long)m.get("organization_id"))).toList();return Map.of("items",items,"scope",scope==null?"all":"managed");
    }

    @Transactional
    public Map<String,Object> add(MembershipRequest body,AdminPrincipal admin){long tenant=access.requireTenant(admin);personVisible(tenant,body.person_id(),admin,true);access.requireOrganization(tenant,body.organization_id());Set<Long>scope=access.managedOrganizations(tenant,admin);if(scope!=null&&!scope.contains(body.organization_id()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"只能把人员分配到你有管理权限的组织");Boolean disabled=repository.organizationDisabled(body.organization_id());if(Boolean.TRUE.equals(disabled))throw conflict("组织已停用，不能继续分配人员");if("manager".equals(body.role())&&!access.managesAll(tenant,admin))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅租户管理员可任命组织负责人");
        Integer n=repository.membershipCount(body.organization_id(),body.person_id());if(n!=null&&n>0)throw conflict("该人员已在这个组织中");long id;try{id=repository.add(tenant,body.organization_id(),body.person_id(),body.role());}catch(org.springframework.dao.DataIntegrityViolationException e){throw conflict("该人员已在这个组织中");}access.audit(admin,"membership.add","membership",id,tenant,null,Map.of("person_id",body.person_id(),"organization_id",body.organization_id(),"role",body.role()));return Map.of("id",id,"organization_id",body.organization_id(),"role",body.role());}

    @Transactional
    public Map<String,Object> update(long membershipId,MembershipPatchRequest body,AdminPrincipal admin){long tenant=access.requireTenant(admin);var rows=repository.lockMembership(membershipId,tenant);if(rows.isEmpty())throw notFound("成员记录不存在");Object[]r=rows.getFirst();long person=(Long)r[0],org=(Long)r[1];personVisible(tenant,person,admin,true);Set<Long>scope=access.managedOrganizations(tenant,admin);if(scope!=null&&!scope.contains(org))throw notFound("组织不存在或不在管理范围内");if("manager".equals(body.role())&&!access.managesAll(tenant,admin))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅租户管理员可任命组织负责人");Long own=adminPerson(tenant,admin);if(scope!=null&&own!=null&&own==person)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"不能修改自己的成员角色");String before=(String)r[2];repository.changeRole(membershipId,body.role());access.audit(admin,"membership.role_change","membership",membershipId,tenant,null,Map.of("person_id",person,"organization_id",org,"from",before,"to",body.role()));return Map.of("id",membershipId,"role",body.role());}

    @Transactional
    public Map<String,Boolean> remove(long membershipId,AdminPrincipal admin){long tenant=access.requireTenant(admin);var rows=repository.lockMembershipForDelete(membershipId,tenant);if(rows.isEmpty())throw notFound("成员记录不存在");long[]r=rows.getFirst();personVisible(tenant,r[0],admin,true);Set<Long>scope=access.managedOrganizations(tenant,admin);if(scope!=null&&!scope.contains(r[1]))throw notFound("组织不存在或不在管理范围内");Long own=adminPerson(tenant,admin);if(own!=null&&own==r[0])throw conflict("不能把自己移出组织");repository.remove(membershipId);access.audit(admin,"membership.remove","membership",membershipId,tenant,null,Map.of("person_id",r[0],"organization_id",r[1]));return Map.of("removed",true);}

    
    public Map<String,Object> requests(String status,AdminPrincipal admin){long tenant=access.requireTenant(admin);if(!List.of("pending","approved","rejected","withdrawn","all").contains(status))throw bad("申请状态无效");Set<Long>scope=access.managedOrganizations(tenant,admin);List<Map<String,Object>>items=repository.requests(tenant,status,scope);if(scope!=null)items=items.stream().filter(m->!((List<?>)m.get("organizations_in_scope")).isEmpty()).toList();return Map.of("items",items,"scope",scope==null?"all":"managed");}

    @Transactional
    public Map<String,Object> approve(long requestId,ReviewRequest body,AdminPrincipal admin){return review(requestId,body,admin,true);}
    @Transactional
    public Map<String,Object> reject(long requestId,ReviewRequest body,AdminPrincipal admin){return review(requestId,body,admin,false);}
    private Map<String,Object> review(long id,ReviewRequest body,AdminPrincipal admin,boolean approve){long tenant=access.requireTenant(admin);var rows=repository.lockRequest(id,tenant);if(rows.isEmpty())throw notFound("申请不存在或不在管理范围内");Object[]r=rows.getFirst();long person=(Long)r[0],user=(Long)r[1];Set<Long>scope=access.managedOrganizations(tenant,admin);List<Long>orgs=repository.personOrganizations(person);if(scope!=null&&(orgs.isEmpty()||orgs.stream().anyMatch(org->!scope.contains(org))))throw notFound("申请不存在或不在管理范围内");if(!"pending".equals(r[2]))throw conflict("该申请已处理");if(approve){Integer userExists=(repository.lockUser(user)?1:null);if(userExists==null)throw conflict("申请数据不完整，无法通过");var people=repository.lockPerson(person,tenant);if(people.isEmpty())throw conflict("申请数据不完整，无法通过");if((Boolean)people.getFirst()[0])throw conflict("名单记录已停用，请先恢复后再审核");if(people.getFirst()[1]!=null)throw conflict("该名单记录已绑定其他账号");Integer bound=repository.bindingCount(tenant,user);if(bound!=null&&bound>0)throw conflict("该账号在本租户已有绑定的名单记录");int updated=repository.bind(person,user);if(updated!=1)throw conflict("该名单记录已绑定其他账号");}
        String status=approve?"approved":"rejected";repository.finishReview(id,status,admin.id(),body==null?null:body.note());access.audit(admin,approve?"join.approve":"join.reject","join_request",id,tenant,approve?null:body==null?null:body.note(),Map.of("person_id",person,"user_id",user));return repository.request(id,tenant,scope);}

    private void personVisible(long tenant,long person,AdminPrincipal admin,boolean write){if(repository.personCount(tenant,person)==0)throw notFound("人员不存在");Set<Long>scope=access.managedOrganizations(tenant,admin);if(scope==null)return;Long own=adminPerson(tenant,admin);if(own!=null&&own==person)return;List<Long>orgs=repository.personOrganizations(person);if(orgs.isEmpty())return;if(write&&orgs.stream().anyMatch(id->!scope.contains(id)))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该人员不在你的管理范围内");if(orgs.stream().anyMatch(scope::contains))return;if(write)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该人员不在你的管理范围内");throw notFound("人员不存在或不在管理范围内");}
    private Long adminPerson(long tenant,AdminPrincipal admin){return repository.adminPerson(tenant,admin.id());}
    private ResponseStatusException bad(String s){return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,s);}private ResponseStatusException conflict(String s){return new ResponseStatusException(HttpStatus.CONFLICT,s);}private ResponseStatusException notFound(String s){return new ResponseStatusException(HttpStatus.NOT_FOUND,s);}
}
