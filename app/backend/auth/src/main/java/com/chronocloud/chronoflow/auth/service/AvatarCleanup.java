package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.mapper.AvatarCleanupMapper;
import com.chronocloud.chronoflow.common.storage.CleanupBackoff;
import com.chronocloud.chronoflow.common.storage.ObjectDeletion;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Deletes queued avatar objects outside database transactions.
 *
 * <p>Each run first claims due tasks in a short transaction (moving their next
 * attempt into the future as a lease), then performs the object-storage call
 * with no database lock held, then records success or a retryable backoff in a
 * separate short transaction.</p>
 */
@Component
public class AvatarCleanup {
    private final AvatarCleanupMapper mapper;
    private final ObjectStore storage;
    private final TransactionTemplate transactions;
    @Value("${AVATAR_CLEANUP_ENABLED:false}") private boolean enabled;
    @Value("${AVATAR_CLEANUP_LEASE_SECONDS:300}") private int leaseSeconds;
    @Value("${AVATAR_CLEANUP_BATCH:100}") private int batch;

    public AvatarCleanup(AvatarCleanupMapper mapper, ObjectStore storage, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.storage = storage;
        this.transactions = new TransactionTemplate(manager);
    }

    @Scheduled(fixedDelayString = "${AVATAR_CLEANUP_INTERVAL_MS:300000}")
    public void clean() {
        if (!enabled || !storage.storageConfigured()) return;
        List<AvatarCleanupMapper.Task> tasks = transactions.execute(status -> {
            mapper.queueExpired();
            mapper.deleteExpired();
            return mapper.claimDue(Math.max(1, leaseSeconds), Math.max(1, batch));
        });
        if (tasks == null || tasks.isEmpty()) return;
        for (var row : tasks) {
            boolean deleted = ObjectDeletion.delete(storage, row.key());
            int attempts = row.attempts() + 1;
            if (deleted) {
                transactions.executeWithoutResult(status -> mapper.delete(row.id()));
            } else {
                long delay = CleanupBackoff.nextSeconds(attempts);
                OffsetDateTime next = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(delay);
                transactions.executeWithoutResult(status -> mapper.retry(row.id(), attempts, next));
            }
        }
    }
}
