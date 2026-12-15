package com.chronocloud.chronoflow.department.service;
import com.chronocloud.chronoflow.auth.service.*;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import com.chronocloud.chronoflow.department.mapper.*;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
@Service
public class DepartmentAccountActionService {
    private final DepartmentAccountActionMapper accounts;
    private final DepartmentManagementMapper departments;
    private final DepartmentManagementService access;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final SmsOutboxService outbox;
    private final BCryptPasswordEncoder passwords=new BCryptPasswordEncoder();
    public DepartmentAccountActionService(DepartmentAccountActionMapper accounts,DepartmentManagementMapper departments,DepartmentManagementService access,VerificationChallengeService challenges,SmsDeliveryService sms,SmsOutboxService outbox) {this.accounts=accounts;this.departments=departments;this.access=access;this.challenges=challenges;this.sms=sms;this.outbox=outbox;}
    @Transactional
    public Map<String,String> request(long user,long tenant,long department,long account,String action,String ip) {
        validateAction(action); lockAndAuthorize(user,tenant,department,account,action);
        String phone=accounts.lockPhone(user), code=sms.developmentCode();
        boolean development=code!=null;
        if (!development) code=VerificationCodes.sixDigits();
        String subject=subject(user,tenant,department,account,action,phone);
        challenges.issue("department-account-action",subject,ip==null?"unknown":ip,code);
        // 短信由 outbox 在事务提交后发送，锁在调用供应商前已释放；回滚则不会发送。
        if (!development) {outbox.schedule(tenant,"department-account-action",subject,phone,code);return Map.of("message","验证码已发送");}
        return Map.of("message","开发验证码已生成","development_code",code);
    }
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void execute(long user,long tenant,long department,long account,String action,String code,String password) {
        validateAction(action);
        if (action.equals("reset") && (password==null || password.isBlank() || password.getBytes(StandardCharsets.UTF_8).length>72)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"初始密码不能为空且不能超过 72 字节");
        lockAndAuthorize(user,tenant,department,account,action);
        String phone=accounts.lockPhone(user);
        try { challenges.verify("department-account-action",subject(user,tenant,department,account,action,phone),code); }
        catch (ResponseStatusException ex) { departments.auditFailure(user,tenant,department,"account."+action,account); throw ex; }
        if (action.equals("reset")) accounts.reset(account,passwords.encode(password)); else if (action.equals("revoke")) accounts.revoke(account); else accounts.unbind(account);
        departments.audit(user,null,tenant,department,"account."+action,account);
    }
    private void lockAndAuthorize(long user,long tenant,long department,long account,String action) {
        if (departments.lockOrganization(tenant)==null) throw missing();
        Long person=accounts.person(tenant,department,account);
        if (person==null) throw missing();
        accounts.lockPerson(person);
        var target=accounts.lockAccount(tenant,department,account);
        if (target==null || "revoked".equals(target.status())) throw missing();
        access.requireScope(user,tenant,department,!"member".equals(target.role()));
        if (action.equals("revoke") && !"member".equals(target.role())) throw conflict("请先撤销管理员权限；主管理员须先交接");
        if (action.equals("reset") && !"pending".equals(target.status())) throw conflict("只有待申领账号可以重置初始密码");
        if (action.equals("unbind") && (!"active".equals(target.status()) || "primary".equals(target.role()))) throw conflict("主管理员须先交接，且只能解绑已申领账号");
    }
    private void validateAction(String action) {if (!"reset".equals(action) && !"unbind".equals(action) && !"revoke".equals(action)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"操作无效");}
    private String subject(long user,long tenant,long department,long account,String action,String phone) {return user+":"+tenant+":"+department+":"+account+":"+action+":"+phone;}
    private ResponseStatusException missing(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"部门账号不存在或组织不可用");}
    private ResponseStatusException conflict(String text){return new ResponseStatusException(HttpStatus.CONFLICT,text);}
}
