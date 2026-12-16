package com.chronocloud.chronoflow.department.service;
import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.auth.service.*;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import com.chronocloud.chronoflow.department.mapper.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
@Service
public class DepartmentRecoveryService {
    private final TenantAdministratorMapper tenantAdministrators; private final DepartmentManagementMapper departments; private final DepartmentTreeMapper tree; private final DepartmentRoleMapper roles; private final DepartmentManagementService access;
    private final PlatformRecoveryMapper platform; private final VerificationChallengeService challenges; private final SmsDeliveryService sms; private final SmsOutboxService outbox; private final ObjectMapper json;
    public DepartmentRecoveryService(DepartmentManagementMapper departments,DepartmentTreeMapper tree,DepartmentRoleMapper roles,DepartmentManagementService access,PlatformRecoveryMapper platform,VerificationChallengeService challenges,SmsDeliveryService sms,SmsOutboxService outbox,ObjectMapper json,TenantAdministratorMapper tenantAdministrators){this.tenantAdministrators=tenantAdministrators;this.departments=departments;this.tree=tree;this.roles=roles;this.access=access;this.platform=platform;this.challenges=challenges;this.sms=sms;this.outbox=outbox;this.json=json;}
    @Transactional
    public Map<String,String> request(long user,long tenant,long department,long successor,String reason,String ip){
        validateReason(reason);validateUpper(user,tenant,department,successor);
        String phone=roles.lockPhone(user), code=sms.developmentCode(); boolean development=code!=null;
        if(!development)code=VerificationCodes.sixDigits();
        challenges.issue("primary-recovery",subject(user,tenant,department,successor,reason,phone),ip==null?"unknown":ip,code);
        if(!development){outbox.schedule(tenant,"primary-recovery",subject(user,tenant,department,successor,reason,phone),phone,code);return Map.of("message","验证码已发送");}return Map.of("message","开发验证码已生成","development_code",code);
    }
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void recover(long user,long tenant,long department,long successor,String reason,String code,boolean confirmed){
        validateReason(reason);if(!confirmed)throw bad("请确认主管理员恢复");
        var pair=validateUpper(user,tenant,department,successor);
        String phone=roles.lockPhone(user);
        try { challenges.verify("primary-recovery",subject(user,tenant,department,successor,reason,phone),code); }
        catch (ResponseStatusException ex) { departments.auditFailure(user,tenant,department,"primary.recover",successor); throw ex; }
        apply(user,null,tenant,department,pair,reason);
    }
    public Map<String,Object> rootDetails(AdminPrincipal actor,String code){
        requirePlatform(actor); String normalized=code.strip().toUpperCase(Locale.ROOT); Long tenant=platform.tenantId(normalized); if(tenant!=null && tenantAdministrators.hasAny(tenant))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该租户的部门由租户管理员管理"); if(platform.rootCount(normalized)>1)throw conflict("该租户拥有多个一级部门，请由租户管理员处理部门恢复"); var root=platform.root(normalized); if(root==null)throw missing();
        return Map.of("root",root,"accounts",departments.accounts(root.tenantId(),root.departmentId()));
    }
    @Transactional
    public long createRootAdministrator(AdminPrincipal actor,long tenant,long department,String number,String password,String reason,boolean confirmed){
        requirePlatform(actor);validateReason(reason);if(!confirmed)throw bad("请确认创建恢复用管理员账号");
        if(number==null || number.isBlank() || number.strip().length()>40 || password==null || password.isBlank() || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)throw bad("工号或初始密码无效");
        if(departments.lockOrganization(tenant)==null)throw missing();
        if(tenantAdministrators.hasAny(tenant))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该租户的部门由租户管理员管理");
        var node=tree.lock(tenant,department);if(node==null || node.parentId()!=null)throw missing();
        long person=departments.ensurePerson(tenant,number.strip());
        Long account;
        try { account=departments.createAccount(tenant,department,person,"admin",new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password)); }
        catch(org.springframework.dao.DataIntegrityViolationException ex){throw conflict("该工号已在一级部门存在");}
        if(account==null)throw conflict("该工号已在一级部门存在");
        roles.recoveryAdminAudit(actor.id(),tenant,department,account,reason.strip());
        return account;
    }
    private void requirePlatform(AdminPrincipal actor){if(actor==null || !"super_admin".equals(actor.role()))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅平台管理员可操作");}
    @Transactional
    public void recoverRoot(AdminPrincipal actor,long tenant,long department,long successor,String reason,boolean confirmed){
        validateReason(reason);if(!confirmed)throw bad("请确认主管理员恢复");
        requirePlatform(actor);
        if(departments.lockOrganization(tenant)==null)throw missing();
        if(tenantAdministrators.hasAny(tenant))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该租户的部门由租户管理员管理");
        var node=tree.lock(tenant,department);if(node==null)throw missing();
        if(node.parentId()!=null)throw new ResponseStatusException(HttpStatus.FORBIDDEN,"平台恢复仅适用于一级部门");
        apply(null,actor.id(),tenant,department,validatePair(tenant,department,successor),reason);
    }
    private Pair validateUpper(long user,long tenant,long department,long successor){
        if(departments.lockOrganization(tenant)==null)throw missing();
        var node=tree.lock(tenant,department);if(node==null)throw missing();
        if(node.parentId()==null) { if(!tenantAdministrators.manages(user,tenant)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"一级部门由租户管理员恢复"); }
        else access.requireScope(user,tenant,node.parentId(),true);
        return validatePair(tenant,department,successor);
    }
    private Pair validatePair(long tenant,long department,long successor){
        var primary=roles.lockPrimary(tenant,department);var next=roles.lockAccount(tenant,department,successor);
        if(primary==null)throw conflict("部门主管理员记录不存在，请联系平台处理");
        if(next==null || next.id()==primary.id() || !"admin".equals(next.role()) || !"active".equals(next.status()) || next.userId()==null) throw conflict("接任人必须是本部门已申领的其他管理员");
        return new Pair(primary,next);
    }
    private void apply(Long user,Long admin,long tenant,long department,Pair pair,String reason){
        roles.changeRole(pair.primary().id(),"admin");roles.changeRole(pair.next().id(),"primary");
        roles.recoveryAudit(user,admin,tenant,department,pair.primary().id(),pair.next().id(),reason.strip());
        if(pair.primary().userId()!=null)roles.notifyUser(pair.primary().userId(),tenant,department,"部门主管理员身份已由上级恢复交接，你保留管理员权限。");
        roles.notifyUser(pair.next().userId(),tenant,department,"你已被指定为部门主管理员。");
    }
    private String subject(long user,long tenant,long department,long successor,String reason,String phone){return user+":"+tenant+":"+department+":"+successor+":"+phone+":"+challenges.digest(reason.strip());}
    private void validateReason(String reason){if(reason==null || reason.isBlank() || reason.length()>500)throw bad("请填写恢复原因");}
    private ResponseStatusException bad(String text){return new ResponseStatusException(HttpStatus.BAD_REQUEST,text);}
    private ResponseStatusException missing(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"组织或部门不存在");}
    private ResponseStatusException conflict(String text){return new ResponseStatusException(HttpStatus.CONFLICT,text);}
    private record Pair(DepartmentRoleMapper.Account primary,DepartmentRoleMapper.Account next){}
}
