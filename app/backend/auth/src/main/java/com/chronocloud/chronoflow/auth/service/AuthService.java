package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AuthMapper;
import com.chronocloud.chronoflow.auth.model.AuthRequests.ConsentRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.EmailCodeRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.EmailCodeVerifyRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.OtpVerifyRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PasswordLoginRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PhoneChangeCodeRequest;
import com.chronocloud.chronoflow.auth.model.AuthRequests.PhoneChangeVerifyRequest;
import com.chronocloud.chronoflow.auth.model.AuthResponses.ConsentResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.EmailVerifiedResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.MessageResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.PhoneChangeResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.TokenResponse;
import com.chronocloud.chronoflow.auth.model.AuthResponses.UserSummary;
import com.chronocloud.chronoflow.auth.security.TokenHash;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.OkResponse;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {
    private static final SecureRandom NUMBER_RANDOM = new SecureRandom();
    private final AuthMapper mapper;
    private final JwtEncoder encoder;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final EmailDeliveryService emailDelivery;
    private final SmsOutboxService outbox;
    private final UserTokenVersions tokenVersions;
    private final ContactData contacts;
    private final PersonalPasswordService passwords;
    @Value("${APP_ENV:development}") private String appEnv;
    @Value("${DEV_OTP:}") private String devOtp;
    @Value("${chronoflow.legal-policy-version:1.0}") private String legalPolicyVersion = "1.0";
    @Value("${chronoflow.legal-policy-legacy-versions:1.1}") private String legalPolicyLegacyVersions = "1.1";

    public AuthService(AuthMapper mapper, JwtEncoder encoder, VerificationChallengeService challenges,
            SmsDeliveryService sms, EmailDeliveryService emailDelivery, SmsOutboxService outbox,
            UserTokenVersions tokenVersions, ContactData contacts, PersonalPasswordService passwords) {
        this.mapper = mapper;
        this.encoder = encoder;
        this.challenges = challenges;
        this.sms = sms;
        this.emailDelivery = emailDelivery;
        this.outbox = outbox;
        this.tokenVersions = tokenVersions;
        this.contacts = contacts;
        this.passwords = passwords;
    }

    @Transactional
    public MessageResponse requestCode(OtpRequest body, String remoteAddress) {
        String developmentCode = sms.developmentCode();
        String code = developmentCode == null ? VerificationCodes.sixDigits() : developmentCode;
        String ip = remoteAddress == null ? "unknown" : remoteAddress;
        challenges.issue("sms", body.phone(), ip, code);
        if (developmentCode == null) {
            outbox.schedule("sms", body.phone(), body.phone(), code);
            return new MessageResponse("验证码已发送", null);
        }
        return new MessageResponse("Development code ready", developmentCode);
    }

    @Transactional
    public MessageResponse requestPhoneChangeCode(long userId, PhoneChangeCodeRequest body, String remoteAddress) {
        String currentPhone = contacts.decryptPhone(userId, mapper.phone(userId));
        String phone = body.phone().trim();
        String kind;
        if ("current".equals(body.target())) {
            if (!phone.equals(currentPhone)) throw ApiException.badRequest("当前手机号不匹配");
            kind = "phone-change-current";
        } else {
            if (phone.equals(currentPhone)) throw ApiException.badRequest("新手机号与当前手机号相同");
            Integer exists = mapper.phoneCount(contacts.phoneIndex(phone));
            if (exists != null && exists > 0) throw ApiException.conflict("该手机号已绑定其他账号");
            kind = "phone-change-new";
        }
        String subject = userId + ":" + phone;
        String developmentCode = sms.developmentCode();
        String code = developmentCode == null ? VerificationCodes.sixDigits() : developmentCode;
        String ip = remoteAddress == null ? "unknown" : remoteAddress;
        challenges.issue(kind, subject, ip, code);
        if (developmentCode == null) {
            outbox.schedule(kind, subject, phone, code);
            return new MessageResponse("验证码已发送", null);
        }
        return new MessageResponse("开发验证码已生成", developmentCode);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public PhoneChangeResponse verifyPhoneChange(long userId, PhoneChangeVerifyRequest body) {
        String currentPhone = contacts.decryptPhone(userId, mapper.phone(userId));
        String phone = body.phone().trim();
        if (phone.equals(currentPhone)) throw ApiException.badRequest("新手机号与当前手机号相同");
        Integer exists = mapper.otherPhoneCount(contacts.phoneIndex(phone), userId);
        if (exists != null && exists > 0) throw ApiException.conflict("该手机号已绑定其他账号");
        challenges.verifyTogether(List.of(
                new VerificationChallengeService.Entry("phone-change-current", userId + ":" + currentPhone, body.current_code()),
                new VerificationChallengeService.Entry("phone-change-new", userId + ":" + phone, body.new_code())));
        try {
            mapper.changePhone(userId, contacts.encryptPhone(userId, phone), contacts.phoneIndex(phone));
        } catch (org.springframework.dao.DuplicateKeyException conflict) {
            org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            throw ApiException.conflict("该手机号已绑定其他账号");
        }
        mapper.deletePhoneFragments(userId);
        mapper.addPhoneFragments(userId, contacts.phoneFragments(phone));
        tokenVersions.invalidateAll(userId);
        return new PhoneChangeResponse(phone, true);
    }

    public MessageResponse requestEmailCode(long userId, EmailCodeRequest body, String remoteAddress) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        validateEmail(email);
        Integer bound = mapper.emailCount(contacts.emailIndex(email));
        if (bound != null && bound > 0) throw ApiException.conflict("该邮箱已绑定账号");
        boolean configured = emailDelivery.configured();
        if (!configured && !"test".equalsIgnoreCase(appEnv)) {
            throw ApiException.serviceUnavailable("邮箱服务尚未配置");
        }
        String code;
        if (configured) {
            code = VerificationCodes.sixDigits();
        } else {
            if (devOtp == null || devOtp.isBlank())
                throw ApiException.serviceUnavailable("DEV_OTP is not configured");
            code = devOtp;
        }
        var reservation = challenges.reserve("email", userId + ":" + email,
                remoteAddress == null ? "unknown" : remoteAddress, code);
        if (configured) {
            try {
                emailDelivery.send(email, code);
            } catch (RuntimeException failure) {
                challenges.failSend(reservation);
                throw failure;
            }
            return new MessageResponse("验证码已发送", null);
        }
        return new MessageResponse("开发验证码已生成", code);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public EmailVerifiedResponse verifyEmailCode(long userId, EmailCodeVerifyRequest body) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        validateEmail(email);
        challenges.verify("email", userId + ":" + email, body.code());
        var bound = mapper.lockEmail(contacts.emailIndex(email));
        if (!bound.isEmpty() && bound.getFirst() != userId) throw ApiException.conflict("该邮箱已绑定账号");
        mapper.removeEmail(userId);
        try {
            mapper.addEmail(userId, contacts.encryptEmail(userId, email),
                    contacts.emailIndex(email), OffsetDateTime.now(ZoneOffset.UTC));
        } catch (org.springframework.dao.DuplicateKeyException conflict) {
            org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            throw ApiException.conflict("该邮箱已绑定账号");
        }
        return new EmailVerifiedResponse(email, true);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public TokenResponse verify(OtpVerifyRequest body) {
        requireConsent(body.age_confirmed(), body.legal_policy_version());
        challenges.verify("sms", body.phone(), body.code());
        Instant now = Instant.now();
        String phoneIndex = contacts.phoneIndex(body.phone());
        AuthMapper.UserRow user = mapper.findByPhone(phoneIndex);
        for (int attempt = 0; attempt < 240 && user == null; attempt++) {
            String number = ChronoflowNumberGenerator.generate(NUMBER_RANDOM, ChronoflowNumberGenerator.lengthForAttempt(attempt));
            if (mapper.claimNumber(number) == null) continue;
            long id = mapper.nextUserId();
            int inserted = mapper.createUserIfMissing(id, contacts.encryptPhone(id, body.phone()),
                    phoneIndex, number, body.legal_policy_version(), sqlTime(now));
            if (inserted == 1) mapper.addPhoneFragments(id, contacts.phoneFragments(body.phone()));
            else mapper.releaseUnassignedNumber(number);
            user = mapper.findByPhone(phoneIndex);
        }
        if (user == null) throw new IllegalStateException("Unable to allocate a unique account number");
        if (user.disabled()) throw ApiException.accountDisabled("Account disabled");
        mapper.updateConsentIfNewer(user.id(), body.legal_policy_version(), sqlTime(now));
        return token(user.id(), tokenVersions.invalidateAll(user.id()), now);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public TokenResponse passwordLogin(PasswordLoginRequest body, String remoteAddress) {
        requireConsent(body.age_confirmed(), body.legal_policy_version());
        var authenticated = passwords.authenticateUser(body.phone(), body.password(), remoteAddress);
        AuthMapper.UserRow user = mapper.findByPhone(contacts.phoneIndex(body.phone().strip()));
        if (user == null || user.id() != authenticated.userId() || user.disabled()) {
            throw ApiException.unauthorized("手机号或密码错误");
        }
        Instant now = Instant.now();
        mapper.updateConsentIfNewer(authenticated.userId(), body.legal_policy_version(), sqlTime(now));
        return token(authenticated.userId(), tokenVersions.invalidateAll(authenticated.userId()), now);
    }

    private TokenResponse token(long userId, long version, Instant now) {
        JwtClaimsSet claims = JwtClaimsSet.builder().subject(Long.toString(userId))
                .id(UUID.randomUUID().toString()).claim("type", "user").claim("ver", version)
                .issuedAt(now).expiresAt(now.plus(30, ChronoUnit.DAYS)).build();
        String token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).type("JWT").build(), claims)).getTokenValue();
        String encryptedPhone = mapper.phone(userId);
        String phone = contacts.decryptPhone(userId, encryptedPhone);
        return new TokenResponse(token, "bearer", new UserSummary(userId, phone));
    }

    @Transactional
    public ConsentResponse recordConsent(long userId, ConsentRequest body) {
        if (!body.age_confirmed()) {
            throw ApiException.unprocessable("请确认年龄声明并同意当前用户协议和隐私政策");
        }
        String policy = body.legal_policy_version().trim();
        if (policy.isEmpty()) throw ApiException.unprocessable("法律政策版本不能为空");
        if (body.accepted_at().isAfter(OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(5))) {
            throw ApiException.unprocessable("同意时间不能晚于当前时间");
        }
        int updated = mapper.updateConsentIfNewer(userId, policy, body.accepted_at());
        return new ConsentResponse(true, updated > 0);
    }

    public OkResponse logout(String raw, Jwt jwt) {
        mapper.deleteExpiredTokens();
        mapper.revokeToken(TokenHash.sha256(raw), sqlTime(jwt.getExpiresAt()));
        return new OkResponse(true);
    }

    private void requireConsent(boolean ageConfirmed, String policy) {
        if (!ageConfirmed || policy == null || policy.isBlank()) {
            throw ApiException.badRequest("请确认年龄声明并同意当前用户协议和隐私政策");
        }
        String submitted = policy.trim();
        boolean accepted = legalPolicyVersion.equals(submitted);
        if (!accepted && legalPolicyLegacyVersions != null) {
            for (String legacy : legalPolicyLegacyVersions.split(",")) {
                if (legacy.trim().equals(submitted)) {
                    accepted = true;
                    break;
                }
            }
        }
        // 兼容尚未升级的旧客户端，使其能够登录后通过应用内更新器升级。
        if (!accepted) {
            throw ApiException.unprocessable("法律政策版本已更新，请重新同意并提交当前版本");
        }
    }

    private void validateEmail(String email) {
        if (!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
            throw ApiException.unprocessable("请输入有效的邮箱地址");
        }
    }

    private static OffsetDateTime sqlTime(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }
}
