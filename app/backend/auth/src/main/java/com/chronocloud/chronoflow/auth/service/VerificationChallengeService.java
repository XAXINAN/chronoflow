package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.ServiceSecrets;

import com.chronocloud.chronoflow.auth.mapper.VerificationChallengeMapper;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class VerificationChallengeService {
    private final VerificationChallengeMapper mapper;
    private final TransactionTemplate transactions;
    private final String secret;

    public VerificationChallengeService(VerificationChallengeMapper mapper, PlatformTransactionManager manager,
            @Value("${chronoflow.verification-challenge-secret:}") String configuredSecret,
            @Value("${chronoflow.jwt-secret:}") String jwtSecret,
            @Value("${APP_ENV:development}") String appEnv,
            Environment environment) {
        this.mapper = mapper;
        this.secret = ServiceSecrets.resolve(
                "VERIFICATION_CHALLENGE_SECRET", configuredSecret, jwtSecret, appEnv, environment);
        this.transactions = new TransactionTemplate(manager);
        this.transactions.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    /**
     * Reserves a challenge and a send attempt. The reservation is committed
     * before the provider is called so concurrent requests cannot bypass the
     * cooldown; on a genuine provider failure the caller must invoke
     * {@link #failSend(Reservation)} to release the cooldown.
     */
    public Reservation reserve(String kind, String subject, String ip, String code) {
        String subjectKey = digest(kind + ":" + subject);
        String ipKey = digest(ip);
        ApiException result = transactions.execute(status -> {
            advisoryLock("ip:" + ipKey);
            advisoryLock("subject:" + subjectKey);
            mapper.deleteOldSends();
            Instant latest = mapper.latestSend(subjectKey);
            if (latest != null && Duration.between(latest, Instant.now()).compareTo(Duration.ofSeconds(60)) < 0)
                return ApiException.tooManyRequests("请稍后再获取验证码");
            Integer sent = mapper.sendCount(ipKey);
            if (sent != null && sent >= 10)
                return ApiException.tooManyRequests("请求过于频繁，请稍后再试");
            mapper.deleteChallenge(subjectKey);
            mapper.createChallenge(subjectKey, digest(subjectKey + ":" + code), Instant.now().plus(Duration.ofMinutes(5)));
            mapper.recordSend(subjectKey,ipKey);
            return null;
        });
        if (result != null) throw result;
        return new Reservation(subjectKey, kind);
    }

    /** Reserve-only variant kept for callers that do not know the send outcome. */
    public void issue(String kind, String subject, String ip, String code) {
        reserve(kind, subject, ip, code);
    }

    /**
     * Records a failed provider delivery: the challenge is discarded and the
     * send row is moved under a failure key so the subject may retry at once.
     * The row still counts toward the per-IP abuse budget until it ages out.
     */
    public void failSend(Reservation reservation) {
        transactions.executeWithoutResult(status -> {
            advisoryLock("subject:" + reservation.subjectKey());
            mapper.deleteChallenge(reservation.subjectKey());
            mapper.markSendFailed(reservation.subjectKey(), digest("failed:" + reservation.subjectKey()));
        });
    }

    public void verify(String kind, String subject, String code) {
        String key = digest(kind + ":" + subject);
        ApiException result = transactions.execute(status -> {
            advisoryLock("subject:" + key);
            var rows = mapper.lockChallenge(key);
            if (rows.isEmpty()) return ApiException.unauthorized("验证码无效或已过期");
            VerificationChallengeMapper.Challenge challenge = rows.getFirst();
            if (!challenge.expiresAt().isAfter(Instant.now())) {
                mapper.deleteChallenge(key);
                return ApiException.unauthorized("验证码无效或已过期");
            }
            if (challenge.attempts() >= 5) {
                mapper.deleteChallenge(key);
                return ApiException.tooManyRequests("验证码尝试次数过多，请重新获取");
            }
            if (!MessageDigest.isEqual(challenge.hash().getBytes(StandardCharsets.US_ASCII), digest(key + ":" + code).getBytes(StandardCharsets.US_ASCII))) {
                mapper.incrementAttempts(key);
                return ApiException.unauthorized("验证码错误");
            }
            mapper.deleteChallenge(key);
            return null;
        });
        if (result != null) throw result;
    }

    public void verifyTogether(List<Entry> entries) {
        ApiException result = transactions.execute(status -> {
            var keys = entries.stream().map(entry -> digest(entry.kind() + ":" + entry.subject())).distinct().sorted().toList();
            keys.forEach(key -> advisoryLock("subject:" + key));
            Instant now = Instant.now();
            var valid = new java.util.ArrayList<String>();
            ApiException firstError = null;
            for (Entry entry : entries) {
                String key = digest(entry.kind() + ":" + entry.subject());
                var rows = mapper.lockChallenge(key);
                if (rows.isEmpty()) {
                    firstError = firstError == null ? ApiException.unauthorized("验证码无效或已过期") : firstError;
                } else {
                    VerificationChallengeMapper.Challenge challenge = rows.getFirst();
                    if (!challenge.expiresAt().isAfter(now)) {
                        mapper.deleteChallenge(key);
                        firstError = firstError == null ? ApiException.unauthorized("验证码无效或已过期") : firstError;
                    } else if (challenge.attempts() >= 5) {
                        mapper.deleteChallenge(key);
                        firstError = firstError == null ? ApiException.tooManyRequests("验证码尝试次数过多，请重新获取") : firstError;
                    } else if (!MessageDigest.isEqual(challenge.hash().getBytes(StandardCharsets.US_ASCII), digest(key + ":" + entry.code()).getBytes(StandardCharsets.US_ASCII))) {
                        mapper.incrementAttempts(key);
                        firstError = firstError == null ? ApiException.unauthorized("验证码错误") : firstError;
                    } else {
                        valid.add(key);
                    }
                }
            }
            if (firstError == null) valid.forEach(key -> mapper.deleteChallenge(key));
            return firstError;
        });
        if (result != null) throw result;
    }

    public String digest(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) { throw new IllegalStateException("HMAC unavailable", exception); }
    }

    private void advisoryLock(String value) {
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            mapper.advisoryLock(ByteBuffer.wrap(bytes).getLong());
        } catch (Exception exception) { throw new IllegalStateException("Could not lock verification key", exception); }
    }

    public record Reservation(String subjectKey, String kind) {}
    public record Entry(String kind, String subject, String code) {}
}
