package com.chronocloud.chronoflow.department.service;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.department.mapper.DepartmentManagementMapper;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DepartmentLoginService {
    private final AuthMapper users;
    private final DepartmentManagementMapper departments;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final JwtEncoder encoder;
    public DepartmentLoginService(AuthMapper users, DepartmentManagementMapper departments, VerificationChallengeService challenges, SmsDeliveryService sms, JwtEncoder encoder) {
        this.users=users; this.departments=departments; this.challenges=challenges; this.sms=sms; this.encoder=encoder;
    }
    public Map<String,String> requestCode(String phone, String ip) {
        String number=phone.strip();
        String code=sms.developmentCode();
        boolean development=code!=null;
        if (!development) code=String.format("%06d",new SecureRandom().nextInt(1_000_000));
        challenges.issue("department-login", number, ip == null ? "unknown" : ip, code);
        if (!development) { sms.send(number,code); return Map.of("message","验证码已发送"); }
        return Map.of("message","开发验证码已生成","development_code",code);
    }
    public Map<String,Object> login(String phone, String code) {
        String number=phone.strip();
        challenges.verify("department-login",number,code);
        var user=users.findByPhone(number);
        if (user==null || user.disabled())
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"手机号或验证码不正确");
        if (departments.managedDepartments(user.id()).isEmpty())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该账号没有部门管理权限");
        return issueForUser(user.id());
    }
    public Map<String,Object> issueForUser(long userId) {
        if (departments.managedDepartments(userId).isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"该账号没有部门管理权限");
        Instant now=Instant.now();
        JwtClaimsSet claims=JwtClaimsSet.builder().subject(Long.toString(userId)).claim("type","user").id(UUID.randomUUID().toString()).issuedAt(now).expiresAt(now.plus(8,ChronoUnit.HOURS)).build();
        String token=encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(),claims)).getTokenValue();
        return Map.of("access_token",token,"token_type","bearer");
    }
}
