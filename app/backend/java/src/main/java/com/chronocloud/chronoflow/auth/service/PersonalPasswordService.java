package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.PersonalPasswordMapper;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class PersonalPasswordService {
    private static final String DUMMY_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";
    private final PersonalPasswordMapper mapper;
    private final VerificationChallengeService challenges;
    private final SmsDeliveryService sms;
    private final SmsOutboxService outbox;
    private final UserTokenVersions tokenVersions;
    private final TransactionTemplate transactions;
    private final ContactData contacts;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    public PersonalPasswordService(PersonalPasswordMapper mapper, VerificationChallengeService challenges,
            SmsDeliveryService sms, SmsOutboxService outbox, UserTokenVersions tokenVersions,
            PlatformTransactionManager manager, ContactData contacts) {
        this.mapper = mapper;
        this.challenges = challenges;
        this.sms = sms;
        this.outbox = outbox;
        this.tokenVersions = tokenVersions;
        this.transactions = new TransactionTemplate(manager);
        this.contacts = contacts;
    }

    @Transactional
    public Map<String, String> requestCode(long user, String ip) {
        String encryptedPhone = mapper.lockPhone(user);
        if (encryptedPhone == null) throw unavailable();
        String phone = contacts.decryptPhone(user, encryptedPhone);
        String code = sms.developmentCode();
        boolean development = code != null;
        if (!development) code = VerificationCodes.sixDigits();
        challenges.issue("personal-password", user + ":" + phone, ip == null ? "unknown" : ip, code);
        if (!development) {
            outbox.schedule("personal-password", user + ":" + phone, phone, code);
            return Map.of("message", "验证码已发送");
        }
        return Map.of("message", "开发验证码已生成", "development_code", code);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public void setPassword(long user, String code, String password) {
        if (password == null || password.length() < 12
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw ApiException.badRequest("密码长度须至少 12 字符，且不超过 72 字节");
        }
        String encryptedPhone = mapper.lockPhone(user);
        if (encryptedPhone == null) throw unavailable();
        String phone = contacts.decryptPhone(user, encryptedPhone);
        challenges.verify("personal-password", user + ":" + phone, code);
        mapper.save(user, passwords.encode(password));
        tokenVersions.invalidateAll(user);
    }

    public AuthenticatedUser authenticateUser(String phone, String password, String ip) {
        String number = phone.strip();
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw ApiException.badRequest("密码长度超限");
        }
        LoginResult result = transactions.execute(status -> {
            String subject = challenges.digest("personal-password:" + number);
            String address = challenges.digest("personal-password-ip:" + (ip == null ? "unknown" : ip));
            List.of("ip:" + address, "subject:" + subject).stream().sorted().forEach(this::lock);
            if (mapper.subjectAttempts(subject) >= 10 || mapper.ipAttempts(address) >= 30) {
                return new LoginResult(null, 0, LoginFailure.THROTTLED);
            }
            mapper.attempt(subject, address);
            var user = mapper.lookup(contacts.phoneIndex(number));
            boolean valid = passwords.matches(password, user == null || user.passwordHash() == null
                    ? DUMMY_HASH : user.passwordHash());
            if (user == null || user.disabled() || user.passwordHash() == null) {
                return new LoginResult(null, 0, LoginFailure.INVALID);
            }
            OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
            if (user.lockedUntil() != null && user.lockedUntil().isAfter(now)) {
                return new LoginResult(null, 0, LoginFailure.THROTTLED);
            }
            if (!valid) {
                int failures = user.lockedUntil() != null && !user.lockedUntil().isAfter(now)
                        ? 1 : user.failedAttempts() + 1;
                mapper.failures(user.id(), failures >= 5 ? 0 : failures,
                        failures >= 5 ? now.plusMinutes(15) : null);
                return new LoginResult(null, 0,
                        failures >= 5 ? LoginFailure.THROTTLED : LoginFailure.INVALID);
            }
            mapper.failures(user.id(), 0, null);
            return new LoginResult(user.id(), tokenVersions.currentVersion(user.id()), LoginFailure.NONE);
        });
        if (result.failure() == LoginFailure.THROTTLED) {
            throw ApiException.tooManyRequests("尝试过于频繁，请稍后再试");
        }
        if (result.failure() == LoginFailure.INVALID) {
            throw ApiException.unauthorized("手机号或密码错误");
        }
        return new AuthenticatedUser(result.user(), result.version());
    }

    private void lock(String key) {
        try {
            mapper.advisoryLock(ByteBuffer.wrap(MessageDigest.getInstance("SHA-256")
                    .digest(key.getBytes(StandardCharsets.UTF_8))).getLong());
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private ApiException unavailable() {
        return ApiException.forbidden("账号不可用");
    }

    public record AuthenticatedUser(long userId, long version) {}

    private enum LoginFailure { NONE, INVALID, THROTTLED }
    private record LoginResult(Long user, long version, LoginFailure failure) {}
}
