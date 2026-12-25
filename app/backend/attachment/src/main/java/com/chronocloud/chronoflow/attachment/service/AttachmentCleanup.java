package com.chronocloud.chronoflow.attachment.service;

import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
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
 * Deletes expired staging objects, unbound attachments and queued objects.
 * Storage calls never run while a database row lock is held.
 */
@Component
public class AttachmentCleanup {
    private final AttachmentCleanupMapper mapper;
    private final ObjectStore storage;
    private final TransactionTemplate transactions;

    @Value("${ATTACHMENT_CLEANUP_ENABLED:false}") private boolean enabled;
    @Value("${ATTACHMENT_CLEANUP_LEASE_SECONDS:300}") private int leaseSeconds;
    @Value("${ATTACHMENT_CLEANUP_BATCH:100}") private int batch;
    @Value("${ATTACHMENT_ORPHAN_HOURS:24}") private int orphanHours;
    @Value("${ATTACHMENT_CLEANUP_GRACE_SECONDS:60}") private int graceSeconds;

    public AttachmentCleanup(AttachmentCleanupMapper mapper, ObjectStore storage,
            PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.storage = storage;
        this.transactions = new TransactionTemplate(manager);
    }

    @Scheduled(fixedDelayString = "${ATTACHMENT_CLEANUP_INTERVAL_MS:300000}")
    public void clean() {
        if (!enabled || !storage.storageConfigured()) return;
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        OffsetDateTime expired = now.minusSeconds(Math.max(1, graceSeconds));
        OffsetDateTime orphanCutoff = now.minusSeconds(Math.max(1, orphanHours) * 3600L);
        int boundedBatch = Math.max(1, batch);
        List<AttachmentCleanupMapper.Task> tasks = transactions.execute(status -> {
            mapper.queueExpiredIntents(expired, boundedBatch);
            mapper.deleteExpiredIntents(expired, boundedBatch);
            mapper.deleteCompletedIntents(expired, boundedBatch);
            for (String key : mapper.deleteOrphans(orphanCutoff, boundedBatch)) {
                if (key != null && !key.isBlank()) mapper.queueCleanupAt(key, now);
            }
            return mapper.claimDue(Math.max(1, leaseSeconds), boundedBatch);
        });
        if (tasks == null || tasks.isEmpty()) return;
        for (var row : tasks) {
            if (mapper.stillReferenced(row.key())) {
                transactions.executeWithoutResult(status -> mapper.dequeue(row.key()));
                continue;
            }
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
