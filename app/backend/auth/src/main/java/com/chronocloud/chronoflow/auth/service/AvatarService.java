package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import com.chronocloud.chronoflow.auth.mapper.AvatarMapper;
import com.chronocloud.chronoflow.auth.model.AvatarResponses.AvatarResponse;
import com.chronocloud.chronoflow.common.model.UploadTicketResponse;
import com.chronocloud.chronoflow.common.storage.ObjectStore;

import com.chronocloud.chronoflow.auth.model.AvatarRequests.UploadRequest;
import com.chronocloud.chronoflow.auth.model.AvatarRequests.CompleteRequest;

import com.aliyun.sdk.service.oss2.models.*;
import com.aliyun.sdk.service.oss2.transport.BinaryData;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Avatar upload/complete state machine.
 *
 * <p>Object-storage calls never run inside a database transaction: the intent is
 * read first, the object is downloaded/normalized/uploaded without locks, and a
 * short transaction then re-locks the intent to commit the state change. A
 * compensation cleanup row is written before the upload so an interrupted
 * process cannot leave an orphan object behind.</p>
 */
@org.springframework.stereotype.Service
public class AvatarService {
    private static final Logger log = LoggerFactory.getLogger(AvatarService.class);
    private final AvatarMapper mapper;
    private final ObjectStore storage;
    private final AvatarProcessingBudget budget;
    private final TransactionTemplate transactions;
    @Value("${AVATAR_UPLOAD_URL_TTL_SECONDS:300}") private int ttl;
    @Value("${AVATAR_MAX_UPLOAD_BYTES:5242880}") private int maxBytes;
    @Value("${AVATAR_ORPHAN_GRACE_SECONDS:3600}") private int orphanGraceSeconds;
    @Value("${AVATAR_CLEANUP_GRACE_SECONDS:60}") private int cleanupGraceSeconds;

    public AvatarService(AvatarMapper mapper, ObjectStore storage, AvatarProcessingBudget budget,
            PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.storage = storage;
        this.budget = budget;
        this.transactions = new TransactionTemplate(manager);
    }

    public UploadTicketResponse start(long user, UploadRequest body) {
        if (!storage.storageConfigured()) throw ApiException.serviceUnavailable("头像存储尚未配置");
        if (!java.util.Set.of("image/jpeg", "image/png", "image/webp").contains(body.content_type())) {
            throw ApiException.unsupportedMediaType("仅支持 JPEG、PNG 或 WebP 图片");
        }
        if (body.size_bytes() <= 0 || body.size_bytes() > maxBytes) {
            throw ApiException.payloadTooLarge("头像文件超过大小限制");
        }
        String id = UUID.randomUUID().toString();
        String key = "avatars/staging/" + user + "/" + id + ".upload";
        try {
            var upload = storage.presignPut(key, body.content_type(), body.size_bytes(), ttl);
            mapper.createIntent(id, user, key, body.size_bytes(), upload.expiresAt());
            return new UploadTicketResponse(id, upload.url(), "PUT", upload.headers(),
                    upload.expiresAt().toString(), maxBytes);
        } catch (Exception e) {
            throw ApiException.serviceUnavailable("无法创建头像上传授权", e);
        }
    }

    public AvatarResponse complete(long user, CompleteRequest body) {
        var found = mapper.findIntent(body.upload_id(), user);
        if (found.isEmpty()) throw ApiException.notFound("头像上传任务不存在");
        AvatarMapper.Intent intent = found.getFirst();
        if (intent.completed() != null) return avatarResponse(mapper.avatar(user));
        if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(intent.expires())) throw ApiException.gone("头像上传授权已过期，请重新选择图片");

        String key = "avatars/users/" + user + "/" + UUID.randomUUID().toString().replace("-","") + ".jpg";
        // Compensation marker: if this process dies before the commit below, the
        // uploaded object is deleted after the orphan grace period.
        mapper.queueCleanupAt(key, OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(Math.max(1, orphanGraceSeconds)));
        try (var client = storage.storageClient()) {
            Long size = client.getObjectMeta(GetObjectMetaRequest.newBuilder().bucket(storage.bucket()).key(intent.key()).build()).contentLength();
            if (size == null || size != intent.size() || size > maxBytes) throw ApiException.payloadTooLarge("头像文件大小与上传授权不一致");
            byte[] data;
            try (var result = client.getObject(GetObjectRequest.newBuilder().bucket(storage.bucket()).key(intent.key()).build())) {
                data = result.body().readNBytes(maxBytes + 1);
            }
            if (data.length != intent.size()) throw ApiException.payloadTooLarge("头像文件大小与上传授权不一致");
            byte[] jpeg = budget.normalize(data,maxBytes);
            client.putObject(storage.encryptObject(PutObjectRequest.newBuilder().bucket(storage.bucket()).key(key).body(BinaryData.fromBytes(jpeg)).contentType("image/jpeg").cacheControl("private, max-age=300")).build());
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw ApiException.unprocessable("头像上传未完成或图片无法识别",exception);
        }

        Boolean committed = transactions.execute(status -> {
            var intents = mapper.lockIntent(body.upload_id(), user);
            if (intents.isEmpty()) return false;
            AvatarMapper.Intent locked = intents.getFirst();
            if (locked.completed() != null) return false;
            if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(locked.expires())) {
                throw ApiException.gone("头像上传授权已过期，请重新选择图片");
            }
            String oldKey = mapper.lockAvatar(user);
            mapper.setAvatar(user,key);
            mapper.completeIntent(body.upload_id());
            mapper.dequeueCleanup(key);
            // The staging PUT URL remains usable until expiry, so defer deletion
            // until after the signed authorization can no longer create objects.
            queueAt(locked.key(), locked.expires().plusSeconds(Math.max(1, cleanupGraceSeconds)));
            queueAt(oldKey, OffsetDateTime.now(ZoneOffset.UTC));
            return true;
        });
        if (!Boolean.TRUE.equals(committed)) {
            // Lost a concurrent completion: discard our object and report the winner.
            deleteQuietly(key);
            return avatarResponse(mapper.avatar(user));
        }
        return avatarResponse(key);
    }

    @Transactional
    public AvatarResponse delete(long user) {
        String old = mapper.lockAvatar(user);
        mapper.setAvatar(user,null);
        queueAt(old, OffsetDateTime.now(ZoneOffset.UTC));
        return avatarResponse(null);
    }

    private void queueAt(String key, OffsetDateTime when) {
        if (key != null && !key.isBlank()) mapper.queueCleanupAt(key, when);
    }

    private void deleteQuietly(String key) {
        try (var client = storage.storageClient()) {
            client.deleteObject(DeleteObjectRequest.newBuilder().bucket(storage.bucket()).key(key).build());
            mapper.dequeueCleanup(key);
        } catch (Exception exception) {
            log.warn("Could not discard superseded avatar object; relying on queued cleanup ({})", exception.getClass().getSimpleName());
        }
    }

    private AvatarResponse avatarResponse(String key) { return new AvatarResponse(storage.avatarUrl(key)); }
}
