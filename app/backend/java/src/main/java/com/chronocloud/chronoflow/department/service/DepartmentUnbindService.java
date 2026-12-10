package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import com.chronocloud.chronoflow.department.mapper.DepartmentUnbindMapper;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentUnbindService {
    private final DepartmentUnbindMapper mapper;
    private final DepartmentManagementMapper audits;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final SmsOutboxService outbox;
    public DepartmentUnbindService(DepartmentUnbindMapper mapper, DepartmentManagementMapper audits, VerificationChallengeService challenges, SmsDeliveryService sms, SmsOutboxService outbox) {
        this.mapper=mapper; this.audits=audits; this.challenges=challenges; this.sms=sms; this.outbox=outbox;
    }
    @Transactional
    public Map<String,String> requestCode(long user, long account, String ip) {
        var owned = lockOwned(user, account);
        requireNoHandoverNeeded(owned);
        String phone = mapper.lockPhone(user);
        String code = sms.developmentCode();
        boolean development = code != null;
        if (!development) code = VerificationCodes.sixDigits();
        challenges.issue("department-unbind", subject(user, account, phone), ip == null ? "unknown" : ip, code);
        if (!development) { outbox.schedule(owned.tenantId(), "department-unbind", subject(user, account, phone), phone, code); return Map.of("message", "验证码已发送"); }
        return Map.of("message", "开发验证码已生成", "development_code", code);
    }
    @Transactional(noRollbackFor=ResponseStatusException.class)
    public void unbind(long user, long account, String code) {
        var owned = lockOwned(user, account);
        requireNoHandoverNeeded(owned);
        String phone = mapper.lockPhone(user);
        try { challenges.verify("department-unbind", subject(user, account, phone), code); }
        catch (ResponseStatusException ex) { audits.auditFailure(user,owned.tenantId(),owned.departmentId(),"account.unbind_self",account); throw ex; }
        mapper.unbind(account);
        audits.audit(user, null, owned.tenantId(), owned.departmentId(), "account.unbind_self", account);
    }
    /**
     * 主管理员不能自行解绑；后增加的管理员自行解绑同样会让部门短暂失去全部管理员，
     * 因此须先完成主管理员交接，或在管理员权限被撤销后自行解绑（需求 7.1、7.2）。
     */
    private void requireNoHandoverNeeded(DepartmentUnbindMapper.OwnedAccount owned) {
        if ("primary".equals(owned.role())) throw new ResponseStatusException(HttpStatus.CONFLICT,"请先完成主管理员交接");
        if ("admin".equals(owned.role())) throw new ResponseStatusException(HttpStatus.CONFLICT,"请先完成主管理员交接，或由主管理员撤销你的管理员权限后再解绑");
    }
    private DepartmentUnbindMapper.OwnedAccount lockOwned(long user, long account) {
        var owner = mapper.ownedPerson(account, user);
        if (owner == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"部门账号不存在");
        if (mapper.lockOrganization(owner.tenantId()) == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"组织不可用");
        mapper.lockPerson(owner.personId());
        var owned = mapper.lockAccount(account, user);
        if (owned == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"部门账号不存在");
        return owned;
    }
    private String subject(long user, long account, String phone) { return user+":"+account+":"+phone; }
}
