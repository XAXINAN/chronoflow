package com.chronocloud.chronoflow.attachment.service;

import com.aliyun.sdk.service.oss2.exceptions.ServiceException;
import com.aliyun.sdk.service.oss2.models.DeleteObjectRequest;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.auth.service.ProfileDataService;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Deletes expired staging objects, unbound attachments and queued objects.
 *
 * <p>Like the avatar cleanup job, database claims happen in a short
 * transaction, the object-storage call runs without a row lock, and success or
 * a retryable backoff is persisted separately. A referenced object is never
 * deleted: the compensation row for a just-committed attachment is dropped
 * instead.</p>
 */
@Component
public class AttachmentCleanup {
    private static final Logger log = LoggerFactory.getLogger(AttachmentCleanup.class);
    private final AttachmentCleanupMapper mapper;
    private final ProfileDataService storage;
    private final TransactionTemplate transactions;

    @Value("${ATTACHMENT_CLEANUP_ENABLED:false}") private boolean enabled;
    @Value("${ATTACHMENT_CLEANUP_LEASE_SECONDS:300}") private int leaseSeconds;
    @Value("${ATTACHMENT_CLEANUP_BATCH:100}") private int batch;
    @Value("${ATTACHMENT_ORPHAN_HOURS:24}") private int orphanHours;
    @Value("${ATTACHMENT_CLEANUP_GRACE_SECONDS:60}") private int graceSeconds;

    public AttachmentCleanup(AttachmentCleanupMapper mapper, ProfileDataService storage,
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
        List<AttachmentCleanupMapper.Task> tasks = transactions.execute(status -> {
            mapper.queueExpiredIntents(expired);
            mapper.deleteExpiredIntents(expired);
            mapper.deleteCompletedIntents(expired);
            for (String key : mapper.deleteOrphans(orphanCutoff)) {
                if (key != null && !key.isBlank()) mapper.queueCleanupAt(key, now);
            }
            return mapper.claimDue(Math.max(1, leaseSeconds), Math.max(1, batch));
        });
        if (tasks == null || tasks.isEmpty()) return;
        for (var row : tasks) {
            if (mapper.stillReferenced(row.key())) {
                transactions.executeWithoutResult(status -> mapper.dequeue(row.key()));
                continue;
            }
            boolean deleted = false;
            try (var client = storage.storageClient()) {
                client.deleteObject(DeleteObjectRequest.newBuilder()
                        .bucket(storage.bucket()).key(row.key()).build());
                deleted = true;
            } catch (ServiceException exception) {
                if (exception.statusCode() == 404 || "NoSuchKey".equals(exception.errorCode())) {
                    deleted = true;
                } else {
                    log.warn("Attachment cleanup failed for queued object ({}); retry scheduled",
                            exception.getClass().getSimpleName());
                }
            } catch (Exception exception) {
                log.warn("Attachment cleanup failed for queued object ({}); retry scheduled",
                        exception.getClass().getSimpleName());
            }
            int attempts = row.attempts() + 1;
            if (deleted) {
                transactions.executeWithoutResult(status -> mapper.delete(row.id()));
            } else {
                long delay = Math.min(60L << Math.min(attempts, 10), 86400L);
                OffsetDateTime next = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(delay);
                transactions.executeWithoutResult(status -> mapper.retry(row.id(), attempts, next));
            }
        }
    }
}
