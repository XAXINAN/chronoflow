package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.security.TokenHash;
import com.chronocloud.chronoflow.common.security.VerificationCodes;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;

import com.chronocloud.chronoflow.auth.model.AuthRequests.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;

@org.springframework.stereotype.Service
public class AuthService {
    private final AuthMapper mapper;
    private final JwtEncoder encoder;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final EmailDeliveryService emailDelivery;
    private final UserTokenVersions tokenVersions;
    @Value("${APP_ENV:development}") private String appEnv;
    @Value("${DEV_OTP:123456}") private String devOtp;

    public AuthService(AuthMapper mapper, JwtEncoder encoder,
            VerificationChallengeService challenges, SmsDeliveryService sms, EmailDeliveryService emailDelivery,
            UserTokenVersions tokenVersions) {
        this.mapper = mapper;
        this.encoder = encoder;
        this.challenges = challenges;
        this.sms = sms;
        this.emailDelivery = emailDelivery;
        this.tokenVersions = tokenVersions;
    }

    public Map<String, Object> requestCode(OtpRequest body, String remoteAddress) {
        String developmentCode = sms.developmentCode();
        String code = developmentCode == null
                ? VerificationCodes.sixDigits() : developmentCode;
        var reservation = challenges.reserve("sms", body.phone(),
                remoteAddress == null ? "unknown" : remoteAddress, code);
        if (developmentCode == null) {
            try {
                sms.send(body.phone(), code);
            } catch (RuntimeException failure) {
                // Release the cooldown for a genuine delivery failure; the failed
                // attempt still counts toward the per-IP abuse budget.
                challenges.failSend(reservation);
                throw failure;
            }
            return Map.of("message", "验证码已发送");
        }
        return Map.of("message", "Development code ready", "development_code", developmentCode);
    }

    public Map<String, Object> requestPhoneChangeCode(long userId, PhoneChangeCodeRequest body, String remoteAddress) {
        String currentPhone = mapper.phone(userId);
        String phone = body.phone().trim();
        String kind;
        if ("current".equals(body.target())) {
            if (!phone.equals(currentPhone)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "当前手机号不匹配");
            kind = "phone-change-current";
        } else {
            if (phone.equals(currentPhone)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "新手机号与当前手机号相同");
            Integer exists = mapper.phoneCount(phone);
            if (exists != null && exists > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "该手机号已绑定其他账号");
            kind = "phone-change-new";
        }
        String subject = userId + ":" + phone;
        String developmentCode = sms.developmentCode();
        String code = developmentCode == null ? VerificationCodes.sixDigits() : developmentCode;
        var reservation = challenges.reserve(kind, subject,
                remoteAddress == null ? "unknown" : remoteAddress, code);
        if (developmentCode == null) {
            try {
                sms.send(phone, code);
            } catch (RuntimeException failure) {
                challenges.failSend(reservation);
                throw failure;
            }
            return Map.of("message", "验证码已发送");
        }
        return Map.of("message", "开发验证码已生成", "development_code", developmentCode);
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Map<String, Object> verifyPhoneChange(long userId, PhoneChangeVerifyRequest body) {
        String currentPhone = mapper.phone(userId);
        String phone = body.phone().trim();
        if (phone.equals(currentPhone)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "新手机号与当前手机号相同");
        Integer exists = mapper.otherPhoneCount(phone,userId);
        if (exists != null && exists > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "该手机号已绑定其他账号");
        challenges.verifyTogether(java.util.List.of(
                new VerificationChallengeService.Entry("phone-change-current", userId + ":" + currentPhone, body.current_code()),
                new VerificationChallengeService.Entry("phone-change-new", userId + ":" + phone, body.new_code())));
        mapper.changePhone(userId,phone);
        // The login identifier changed: every previously issued token (including
        // the calling device) is invalidated and the client must sign in again.
        tokenVersions.invalidateAll(userId);
        return Map.of("phone", phone, "changed", true);
    }

    public Map<String,Object> requestEmailCode(long userId, EmailCodeRequest body,String remoteAddress) { String email=body.email().trim().toLowerCase(java.util.Locale.ROOT);
        validateEmail(email);
        Integer bound=mapper.emailCount(email);
        if(bound!=null&&bound>0) throw new ResponseStatusException(HttpStatus.CONFLICT,"该邮箱已绑定账号");
        boolean configured=emailDelivery.configured();
        if(!configured&&!"development".equalsIgnoreCase(appEnv)) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"邮箱服务尚未配置");
        String code=configured?VerificationCodes.sixDigits():devOtp;
        var reservation=challenges.reserve("email",userId+":"+email,remoteAddress==null?"unknown":remoteAddress,code);
        if(configured) {
            try { emailDelivery.send(email,code); }
            catch (RuntimeException failure) { challenges.failSend(reservation); throw failure; }
            return Map.of("message","验证码已发送");
        }
        return Map.of("message","开发验证码已生成","development_code",code);
    }

    @Transactional(noRollbackFor=ResponseStatusException.class)
    public Map<String,Object> verifyEmailCode(long userId, EmailCodeVerifyRequest body) { String email=body.email().trim().toLowerCase(java.util.Locale.ROOT);
        validateEmail(email);
        challenges.verify("email",userId+":"+email,body.code());
        var bound=mapper.lockEmail(email);
        if(!bound.isEmpty()&&bound.getFirst()!=userId) throw new ResponseStatusException(HttpStatus.CONFLICT,"该邮箱已绑定账号");
        mapper.removeEmail(userId);
        mapper.addEmail(userId,email,java.time.OffsetDateTime.now(ZoneOffset.UTC));
        return Map.of("email",email,"verified",true);
    }

    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Map<String, Object> verify(OtpVerifyRequest body) {
        if (!body.age_confirmed() || body.legal_policy_version().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请确认年龄声明并同意当前用户协议和隐私政策");
        }
        challenges.verify("sms", body.phone(), body.code());
        Instant now = Instant.now();
        mapper.createUserIfMissing(body.phone(), body.legal_policy_version(), sqlTime(now));
        AuthMapper.UserRow user = mapper.findByPhone(body.phone());
        if (user.disabled()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account disabled");
        mapper.updateConsent(user.id(), body.legal_policy_version(), sqlTime(now));
        Instant expiry = now.plus(30, ChronoUnit.DAYS);
        JwtClaimsSet claims = JwtClaimsSet.builder().subject(Long.toString(user.id())).id(UUID.randomUUID().toString())
                .claim("type", "user").claim("ver", tokenVersions.currentVersion(user.id()))
                .issuedAt(now).expiresAt(expiry).build();
        String token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims)).getTokenValue();
        return Map.of("access_token", token, "token_type", "bearer",
                "user", Map.of("id", user.id(), "phone", user.phone()));
    }

    @Transactional
    public Map<String,Object> passwordLogin(PasswordLoginRequest body, long userId, long tokenVersion) {
        AuthMapper.UserRow user = mapper.findByPhone(body.phone().strip());
        if (user == null || user.id() != userId || user.disabled()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "手机号或密码错误");
        Instant now = Instant.now();
        mapper.updateConsent(userId, body.legal_policy_version(), sqlTime(now));
        JwtClaimsSet claims = JwtClaimsSet.builder().subject(Long.toString(userId)).id(UUID.randomUUID().toString())
                .claim("type", "user").claim("ver", tokenVersion).issuedAt(now).expiresAt(now.plus(30, ChronoUnit.DAYS)).build();
        String token = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims)).getTokenValue();
        return Map.of("access_token", token, "token_type", "bearer", "user", Map.of("id", userId, "phone", user.phone()));
    }

    /**
     * Records a re-acceptance of the legal policy for an already authenticated
     * user. Older acceptances never overwrite a newer stored acceptance
     * (compare-and-set on legal_policy_accepted_at), so a retried request is
     * idempotent and a stale client cannot downgrade the server record.
     */
    @Transactional
    public Map<String, Object> recordConsent(long userId, ConsentRequest body) {
        if (!body.age_confirmed()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "请确认年龄声明并同意当前用户协议和隐私政策");
        }
        String policy = body.legal_policy_version().trim();
        if (policy.isEmpty()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "法律政策版本不能为空");
        int updated = mapper.updateConsentIfNewer(userId, policy, body.accepted_at());
        return Map.of("ok", true, "updated", updated > 0);
    }

    public Map<String, Boolean> logout(String raw, org.springframework.security.oauth2.jwt.Jwt jwt) {
        try {
            String hash = TokenHash.sha256(raw);
            mapper.deleteExpiredTokens();
            mapper.revokeToken(hash, sqlTime(jwt.getExpiresAt()));
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Logout failed");
        }
        return Map.of("ok", true);
    }

    private void validateEmail(String email) {
        if(!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+"))
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,"请输入有效的邮箱地址");
    }

    private static java.time.OffsetDateTime sqlTime(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

}
