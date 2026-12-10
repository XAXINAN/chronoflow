package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import com.chronocloud.chronoflow.department.mapper.DepartmentRoleMapper;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentRoleService {
    private final DepartmentRoleMapper roles;
    private final DepartmentManagementMapper departments;
    private final DepartmentManagementService access;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final SmsOutboxService outbox;
    public DepartmentRoleService(DepartmentRoleMapper roles, DepartmentManagementMapper departments, DepartmentManagementService access, VerificationChallengeService challenges, SmsDeliveryService sms, SmsOutboxService outbox) {
        this.roles=roles; this.departments=departments; this.access=access; this.challenges=challenges; this.sms=sms; this.outbox=outbox;
    }
    @Transactional
    public void setAdministrator(long user,long tenant,long department,long account,boolean administrator) {
        lockScope(user,tenant,department);
        var target=roles.lockAccount(tenant,department,account);
        if (target == null || "revoked".equals(target.status())) throw notFound();
        if ("primary".equals(target.role())) throw conflict("主管理员须先完成交接");
        String role=administrator ? "admin" : "member";
        if (!role.equals(target.role())) {
            roles.changeRole(account,role);
            departments.audit(user,null,tenant,department,administrator ? "administrator.grant" : "administrator.revoke",account);
        }
    }
    @Transactional
    public Map<String,String> requestTransfer(long user,long tenant,long department,long successor,String ip) {
        lockScope(user,tenant,department);
        validateTransfer(user,tenant,department,successor);
        String phone=roles.lockPhone(user);
        String code=sms.developmentCode();
        boolean development=code!=null;
        if (!development) code=VerificationCodes.sixDigits();
        challenges.issue("department-transfer", subject(user,tenant,department,successor,phone), ip == null ? "unknown" : ip,code);
        if (!development) { outbox.schedule(tenant,"department-transfer",subject(user,tenant,department,successor,phone),phone,code); return Map.of("message","验证码已发送"); }
        return Map.of("message","开发验证码已生成","development_code",code);
    }
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void transfer(long user,long tenant,long department,long successor,String code) {
        lockScope(user,tenant,department);
        var primary=validateTransfer(user,tenant,department,successor);
        String phone=roles.lockPhone(user);
        try { challenges.verify("department-transfer",subject(user,tenant,department,successor,phone),code); }
        catch (ResponseStatusException ex) { departments.auditFailure(user,tenant,department,"primary.transfer",successor); throw ex; }
        var next=roles.lockAccount(tenant,department,successor);
        roles.changeRole(primary.id(),"admin");
        roles.changeRole(successor,"primary");
        departments.audit(user,null,tenant,department,"primary.transfer",successor);
        roles.notifyUser(user,tenant,department,"主管理员身份已交接，你保留部门管理员权限。");
        roles.notifyUser(next.userId(),tenant,department,"你已接任部门主管理员。");
    }
    private DepartmentRoleMapper.Account validateTransfer(long user,long tenant,long department,long successor) {
        var primary=roles.lockPrimary(tenant,department);
        if (primary == null || primary.userId() == null || primary.userId()!=user || !"active".equals(primary.status()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"仅本部门现任主管理员可发起交接");
        var target=roles.lockAccount(tenant,department,successor);
        if (target==null || !"admin".equals(target.role()) || !"active".equals(target.status()) || target.userId()==null || target.id()==primary.id())
            throw conflict("接任人须为本部门已申领的其他管理员");
        return primary;
    }
    private void lockScope(long user,long tenant,long department) {
        if (departments.lockOrganization(tenant)==null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"组织不可用");
        access.requireScope(user,tenant,department,true);
    }
    private String subject(long user,long tenant,long department,long successor,String phone) { return user+":"+tenant+":"+department+":"+successor+":"+phone; }
    private ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT,message); }
    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND,"部门账号不存在"); }
}
