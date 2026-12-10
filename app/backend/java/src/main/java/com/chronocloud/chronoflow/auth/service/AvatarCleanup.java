package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.auth.service.ProfileDataService;

import com.aliyun.sdk.service.oss2.models.DeleteObjectRequest;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import com.chronocloud.chronoflow.auth.mapper.AvatarCleanupMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class AvatarCleanup {
    private final AvatarCleanupMapper mapper;
    private final ProfileDataService storage;
    @Value("${AVATAR_CLEANUP_ENABLED:false}") private boolean enabled;
    public AvatarCleanup(AvatarCleanupMapper mapper, ProfileDataService storage) { this.mapper = mapper; this.storage = storage; }

    @Scheduled(fixedDelayString = "${AVATAR_CLEANUP_INTERVAL_MS:300000}")
    @Transactional
    public void clean() {
        if (!enabled || !storage.storageConfigured()) return;
        mapper.queueExpired();
        mapper.deleteExpired();
        var rows = mapper.lockDue();
        for (var row : rows) {
            try (var client = storage.storageClient()) {
                client.deleteObject(DeleteObjectRequest.newBuilder().bucket(storage.bucket()).key(row.key()).build());
                mapper.delete(row.id());
            } catch (Exception e) {
                int attempts = row.attempts() + 1;
                long delay = Math.min(60L << Math.min(attempts,10),86400L);
                mapper.retry(row.id(), attempts, OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(delay));
                LoggerFactory.getLogger(AvatarCleanup.class).warn("Avatar cleanup failed; retry queued");
            }
        }
    }
}
