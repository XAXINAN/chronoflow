package com.chronocloud.chronoflow.common.maintenance;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Bounded, opt-in cleanup for operational records with a defined lifetime.
 * It never touches audits, user content or backups.
 */
@Component
public class RetentionCleanup {
    private final JdbcTemplate jdbc;
    @Value("${RETENTION_CLEANUP_ENABLED:false}") private boolean enabled;
    @Value("${EVENT_BATCH_RETENTION_HOURS:168}") private long eventBatchHours;
    @Value("${SMS_OUTBOX_RETENTION_DAYS:30}") private long smsOutboxDays;
    @Value("${VERIFICATION_RETENTION_DAYS:7}") private long verificationDays;
    @Value("${RETENTION_BATCH_SIZE:1000}") private int batchSize;

    public RetentionCleanup(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Scheduled(fixedDelayString = "${RETENTION_CLEANUP_INTERVAL_MS:3600000}")
    public void clean() {
        if (!enabled) return;
        int batch = Math.max(1, Math.min(batchSize, 10_000));
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        jdbc.update("DELETE FROM event_batch_requests WHERE ctid IN ("
                        + "SELECT ctid FROM event_batch_requests WHERE created_at < ? LIMIT ?)",
                now.minusHours(Math.max(1, eventBatchHours)), batch);
        jdbc.update("DELETE FROM sms_outbox WHERE id IN ("
                        + "SELECT id FROM sms_outbox WHERE status IN ('sent','failed') AND updated_at < ? LIMIT ?)",
                now.minusDays(Math.max(1, smsOutboxDays)), batch);
        jdbc.update("DELETE FROM verification_challenges WHERE ctid IN ("
                        + "SELECT ctid FROM verification_challenges WHERE expires_at < ? LIMIT ?)",
                now.minusDays(Math.max(1, verificationDays)), batch);
        jdbc.update("DELETE FROM verification_sends WHERE id IN ("
                        + "SELECT id FROM verification_sends WHERE sent_at < ? LIMIT ?)",
                now.minusHours(24), batch);
        jdbc.update("DELETE FROM revoked_user_tokens WHERE token_hash IN ("
                        + "SELECT token_hash FROM revoked_user_tokens WHERE expires_at < now() LIMIT ?)",
                batch);
        jdbc.update("DELETE FROM personal_password_attempts WHERE ctid IN ("
                        + "SELECT ctid FROM personal_password_attempts WHERE created_at < ? LIMIT ?)",
                now.minusDays(1), batch);
    }
}
