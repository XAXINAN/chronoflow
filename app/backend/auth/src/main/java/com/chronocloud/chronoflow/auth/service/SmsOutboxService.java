package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.mapper.SmsOutboxMapper;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.common.security.ServiceSecrets;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 个人密码验证码与短信发送之间的可靠衔接。
 *
 * <p>调用方在业务事务内只调用 {@link #schedule}：验证码与 outbox 行一起提交，
 * 提交完成后才真正调用短信供应商。因此：
 * <ul>
 *   <li>事务回滚时不会发送任何短信，也不会留下 outbox 行；</li>
 *   <li>发送发生在账号行锁释放之后，不会延长锁持有时间；</li>
 *   <li>供应商失败时保留 pending 行按退避重试，长期失败则清理验证码和发送冷却，
 *       用户不会收到一个永远无法使用的验证码。</li>
 * </ul>
 */
@Service
public class SmsOutboxService {
    private static final Logger log = LoggerFactory.getLogger(SmsOutboxService.class);
    private static final int MAX_BACKOFF_SECONDS = 600;
    private static final int MAX_DELIVERY_BATCH = 20;

    private final SmsOutboxMapper mapper;
    private final SmsDeliveryService sms;
    private final VerificationChallengeService challenges;
    private final SecretKeySpec key;
    private final int maxAttempts;
    private final int backoffSeconds;
    private final SecureRandom random = new SecureRandom();
    private final ContactData contacts;

    @Autowired
    public SmsOutboxService(SmsOutboxMapper mapper, SmsDeliveryService sms, VerificationChallengeService challenges,
            @Value("${chronoflow.sms-outbox-secret:}") String configuredSecret,
            @Value("${chronoflow.jwt-secret:}") String jwtSecret,
            @Value("${APP_ENV:development}") String appEnv,
            @Value("${chronoflow.sms-outbox.max-attempts:6}") int maxAttempts,
            @Value("${chronoflow.sms-outbox.retry-backoff-seconds:30}") int backoffSeconds,
            ContactData contacts, Environment environment) {
        this(mapper, sms, challenges,
                ServiceSecrets.resolve("SMS_OUTBOX_SECRET", configuredSecret, jwtSecret, appEnv, environment),
                maxAttempts, backoffSeconds, contacts);
    }

    public SmsOutboxService(SmsOutboxMapper mapper, SmsDeliveryService sms, VerificationChallengeService challenges,
            String secret, int maxAttempts, int backoffSeconds, ContactData contacts) {
        this.mapper = mapper;
        this.sms = sms;
        this.challenges = challenges;
        this.key = new SecretKeySpec(digest(secret + "|sms-outbox"), "AES");
        this.maxAttempts = Math.max(1, maxAttempts);
        this.backoffSeconds = Math.max(1, backoffSeconds);
        this.contacts = contacts;
    }

    /**
     * 在当前事务内登记一次投递，事务提交后才发送。
     * 必须在调用方事务内执行；没有活动事务时立即同步发送（仅用于独立调用场景）。
     */
    public long schedule(String kind, String subject, String phone, String code) {
        String subjectKey = challenges.digest(kind + ":" + subject);
        long id = mapper.nextId();
        mapper.insert(id, kind, subjectKey, contacts.encryptOutboxPhone(id, phone), encrypt(code));
        dispatchAfterCommit(id);
        return id;
    }

    public void dispatchAfterCommit(long id) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { deliverQuietly(id); }
            });
        } else {
            deliverQuietly(id);
        }
    }

    /** 提交后或重试任务的单条投递；返回是否已发送成功。 */
    public boolean deliver(long id) {
        List<SmsOutboxMapper.Claimed> rows = mapper.claim(id);
        if (rows.isEmpty()) return false;
        SmsOutboxMapper.Claimed row = rows.getFirst();
        try {
            String code = decrypt(row.payload());
            if (!row.phoneProtected()) throw new IllegalStateException("Outbox phone is not encrypted");
            sms.send(contacts.decryptOutboxPhone(id, row.phone()), code);
            mapper.markSent(id);
            return true;
        } catch (RuntimeException failure) {
            compensate(id, row, failure);
            return false;
        }
    }

    /**
     * 重试任务：先回收卡在 sending 的行，再投递到期的 pending 行。
     * 由调度线程执行，不影响业务事务和行锁。
     */
    @Scheduled(fixedDelayString = "${chronoflow.sms-outbox.retry-interval-ms:30000}")
    public void retryPending() {
        try {
            mapper.requeueStale();
            for (Long id : mapper.dueIds(MAX_DELIVERY_BATCH)) deliverQuietly(id);
        } catch (RuntimeException failure) {
            log.warn("sms outbox retry failed: {}", failure.getClass().getSimpleName());
        }
    }

    private void deliverQuietly(long id) {
        try {
            deliver(id);
        } catch (RuntimeException failure) {
            log.warn("sms outbox delivery {} failed: {}", id, failure.getClass().getSimpleName());
        }
    }

    private void compensate(long id, SmsOutboxMapper.Claimed row, RuntimeException failure) {
        // Provider exceptions may contain the recipient or request body. Never persist or log them.
        String error = truncate(failure.getClass().getSimpleName());
        if (row.attempts() >= maxAttempts) {
            // 永久失败：删除验证码并释放发送冷却，但保留按 IP 的尝试计数，与认证同步发送路径一致。
            mapper.markFailed(id, error);
            challenges.failSend(new VerificationChallengeService.Reservation(row.subjectKey(), "sms"));
            log.error("sms outbox {} permanently failed after {} attempts: {}", id, row.attempts(), error);
            return;
        }
        mapper.markPending(id, OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(backoff(row.attempts())), error);
        log.warn("sms outbox {} retry scheduled after attempt {}: {}", id, row.attempts(), error);
    }

    private long backoff(int attempts) {
        return Math.min((long) backoffSeconds * attempts, MAX_BACKOFF_SECONDS);
    }

    private String encrypt(String code) {
        try {
            byte[] iv = new byte[12];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
            byte[] encrypted = cipher.doFinal(code.getBytes(StandardCharsets.UTF_8));
            byte[] payload = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, payload, 0, iv.length);
            System.arraycopy(encrypted, 0, payload, iv.length, encrypted.length);
            return Base64.getEncoder().encodeToString(payload);
        } catch (Exception failure) {
            throw new IllegalStateException("sms outbox encryption failed", failure);
        }
    }

    private String decrypt(String payload) {
        if (payload == null) throw new IllegalStateException("sms outbox payload missing");
        try {
            byte[] raw = Base64.getDecoder().decode(payload);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, raw, 0, 12));
            return new String(cipher.doFinal(raw, 12, raw.length - 12), StandardCharsets.UTF_8);
        } catch (Exception failure) {
            throw new IllegalStateException("sms outbox payload cannot be decrypted", failure);
        }
    }

    private static byte[] digest(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (Exception failure) {
            throw new IllegalStateException("SHA-256 unavailable", failure);
        }
    }

    private String truncate(String value) {
        if (value == null) return null;
        return value.length() <= 200 ? value : value.substring(0, 200);
    }
}
