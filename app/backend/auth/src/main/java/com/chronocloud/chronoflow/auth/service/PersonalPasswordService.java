package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.PersonalPasswordMapper;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.common.security.VerificationCodes;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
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
    private static final long PASSWORD_TICKET_TTL_SECONDS = 10 * 60;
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

    /** 校验短信验证码并换取短时修改凭证，第二步只需提交凭证和新密码。 */
    @Transactional(noRollbackFor = ApiException.class)
    public PasswordVerification verifyCode(long user, String code) {
        String encryptedPhone = mapper.lockPhone(user);
        if (encryptedPhone == null) throw unavailable();
        String phone = contacts.decryptPhone(user, encryptedPhone);
        challenges.verify("personal-password", user + ":" + phone, code);
        long expires = Instant.now().plusSeconds(PASSWORD_TICKET_TTL_SECONDS).getEpochSecond();
        String ticket = expires + "." + ticketProof(user, tokenVersions.currentVersion(user), expires);
        return new PasswordVerification(ticket, Instant.ofEpochSecond(expires).toString(),
                mapper.passwordHash(user) != null);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public void setPassword(long user, String ticket, String password, String oldPassword) {
        if (password == null || password.codePointCount(0, password.length()) < 8
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw ApiException.badRequest("密码长度须至少 8 字符，且不超过 72 字节");
        }
        if (!hasRequiredCharacterClasses(password)) {
            throw ApiException.badRequest("密码须同时包含大写字母、小写字母、数字和符号");
        }
        String encryptedPhone = mapper.lockPhone(user);
        if (encryptedPhone == null) throw unavailable();
        verifyTicket(user, ticket);
        String existingHash = mapper.passwordHash(user);
        if (existingHash != null) {
            if (oldPassword == null || oldPassword.isEmpty()) throw ApiException.badRequest("请输入当前密码");
            if (oldPassword.getBytes(StandardCharsets.UTF_8).length > 72
                    || !passwords.matches(oldPassword, existingHash)) {
                throw ApiException.badRequest("当前密码不正确");
            }
        }
        mapper.save(user, passwords.encode(password));
        tokenVersions.invalidateAll(user);
    }

    /** ASCII 可见标点视为符号；要求与客户端的密码校验保持一致。 */
    private static boolean hasRequiredCharacterClasses(String password) {
        boolean upper = false, lower = false, digit = false, symbol = false;
        for (int i = 0; i < password.length(); i++) {
            char c = password.charAt(i);
            if (c >= 'A' && c <= 'Z') upper = true;
            else if (c >= 'a' && c <= 'z') lower = true;
            else if (c >= '0' && c <= '9') digit = true;
            else if ((c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)) symbol = true;
        }
        return upper && lower && digit && symbol;
    }

    private String ticketProof(long user, long version, long expires) {
        return challenges.digest("personal-password-change:" + user + ":" + version + ":" + expires);
    }

    private void verifyTicket(long user, String ticket) {
        if (ticket == null) throw invalidTicket();
        int separator = ticket.indexOf('.');
        if (separator <= 0 || separator == ticket.length() - 1 || ticket.indexOf('.', separator + 1) >= 0) {
            throw invalidTicket();
        }
        long expires;
        try {
            expires = Long.parseLong(ticket.substring(0, separator));
        } catch (NumberFormatException exception) {
            throw invalidTicket();
        }
        if (!Instant.ofEpochSecond(expires).isAfter(Instant.now())) throw invalidTicket();
        String expected = ticketProof(user, tokenVersions.currentVersion(user), expires);
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII),
                ticket.substring(separator + 1).getBytes(StandardCharsets.US_ASCII))) {
            throw invalidTicket();
        }
    }

    private ApiException invalidTicket() {
        return ApiException.badRequest("验证已失效，请重新验证手机验证码");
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
    public record PasswordVerification(String ticket, String expiresAt, boolean hasPassword) {}

    private enum LoginFailure { NONE, INVALID, THROTTLED }
    private record LoginResult(Long user, long version, LoginFailure failure) {}
}
