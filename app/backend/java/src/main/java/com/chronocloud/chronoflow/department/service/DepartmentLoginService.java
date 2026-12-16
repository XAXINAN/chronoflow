package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.service.UserTokenVersions;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentLoginService {
    private final AuthMapper users;
    private final DepartmentManagementMapper departments;
    private final com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final SmsOutboxService outbox;
    private final UserTokenVersions tokenVersions;
    private final JwtEncoder encoder;
    public DepartmentLoginService(AuthMapper users, DepartmentManagementMapper departments, com.chronocloud.chronoflow.department.mapper.TenantAdministratorMapper tenantAdministrators, VerificationChallengeService challenges, SmsDeliveryService sms, SmsOutboxService outbox, UserTokenVersions tokenVersions, JwtEncoder encoder) {
        this.users=users; this.departments=departments; this.tenantAdministrators=tenantAdministrators; this.challenges=challenges; this.sms=sms; this.outbox=outbox; this.tokenVersions=tokenVersions; this.encoder=encoder;
    }
    @Transactional
    public Map<String,String> requestCode(String phone, String ip) {
        String number=phone.strip();
        String code=sms.developmentCode();
        boolean development=code!=null;
        if (!development) code=VerificationCodes.sixDigits();
        challenges.issue("department-login", number, ip == null ? "unknown" : ip, code);
        if (!development) { outbox.schedule(null,"department-login",number,number,code); return Map.of("message","验证码已发送"); }
        return Map.of("message","开发验证码已生成","development_code",code);
    }
    public Map<String,Object> login(String phone, String code) {
        String number=phone.strip();
        challenges.verify("department-login",number,code);
        var user=users.findByPhone(number);
        if (user==null || user.disabled())
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"手机号或验证码不正确");
        if (departments.managedDepartments(user.id()).isEmpty() && !tenantAdministrators.managesAny(user.id()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该账号没有租户或部门管理权限");
        return issueForUser(user.id());
    }
    public Map<String,Object> issueForUser(long userId) {
        if (departments.managedDepartments(userId).isEmpty() && !tenantAdministrators.managesAny(userId)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该账号没有租户或部门管理权限");
        Instant now=Instant.now();
        JwtClaimsSet claims=JwtClaimsSet.builder().subject(Long.toString(userId)).claim("type","user")
                .claim("ver",tokenVersions.currentVersion(userId)).id(UUID.randomUUID().toString()).issuedAt(now).expiresAt(now.plus(8,ChronoUnit.HOURS)).build();
        String token=encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(),claims)).getTokenValue();
        return Map.of("access_token",token,"token_type","bearer");
    }
}
