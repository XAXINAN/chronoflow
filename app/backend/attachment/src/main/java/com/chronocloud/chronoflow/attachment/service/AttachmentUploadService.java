package com.chronocloud.chronoflow.attachment.service;

import com.aliyun.sdk.service.oss2.models.CopyObjectRequest;
import com.aliyun.sdk.service.oss2.models.DeleteObjectRequest;
import com.aliyun.sdk.service.oss2.models.HeadObjectRequest;
import com.aliyun.sdk.service.oss2.models.HeadObjectResult;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentMapper;
import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.CompleteRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.UploadRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.UploadTicketResponse;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Presigned upload and completion state machine for attachments. */
@Service
public class AttachmentUploadService {
    private static final Logger log = LoggerFactory.getLogger(AttachmentUploadService.class);
    private final AttachmentMapper mapper;
    private final AttachmentCleanupMapper cleanups;
    private final ObjectStore storage;
    private final AttachmentViews views;
    private final TransactionTemplate transactions;
    @Value("${ATTACHMENT_UPLOAD_URL_TTL_SECONDS:300}") private int ttl;
    @Value("${ATTACHMENT_MAX_BYTES:15728640}") private int maxBytes;
    @Value("${ATTACHMENT_MAX_ACTIVE_UPLOADS:20}") private int maxActiveUploads;
    @Value("${ATTACHMENT_CLEANUP_GRACE_SECONDS:60}") private int cleanupGraceSeconds;

    public AttachmentUploadService(AttachmentMapper mapper, AttachmentCleanupMapper cleanups,
            ObjectStore storage, AttachmentViews views, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.cleanups = cleanups;
        this.storage = storage;
        this.views = views;
        this.transactions = new TransactionTemplate(manager);
    }

    public UploadTicketResponse startUpload(long user, UploadRequest body) {
        if (!storage.storageConfigured()) {
            throw ApiException.serviceUnavailable("附件存储尚未配置");
        }
        String contentType = normalizeType(body.content_type());
        if (!AttachmentPolicy.allowed(contentType)) {
            throw ApiException.unsupportedMediaType("仅支持 JPG/PNG/WebP 图片、PDF、Word、Excel、PowerPoint 或文本文件");
        }
        int limit = AttachmentPolicy.clampMaxBytes(maxBytes);
        if (!AttachmentPolicy.validSize(body.size_bytes(), limit)) {
            throw ApiException.payloadTooLarge("附件不能超过 15MB");
        }
        String fileName = AttachmentPolicy.sanitizeFileName(body.file_name());
        if (fileName == null) throw ApiException.unprocessable("附件名称无效");
        if (mapper.activeIntentCount(user) >= Math.max(1, maxActiveUploads)) {
            throw ApiException.tooManyRequests("待完成的上传过多，请稍后再试");
        }
        String id = UUID.randomUUID().toString();
        String stagingKey = AttachmentPolicy.stagingObjectKey(user, id);
        try {
            var upload = storage.presignPut(stagingKey, contentType, body.size_bytes(), ttl);
            mapper.createIntent(id, user, stagingKey, fileName, contentType, body.size_bytes(), upload.expiresAt());
            return new UploadTicketResponse(id, upload.url(), "PUT", upload.headers(),
                    upload.expiresAt().toString(), limit);
        } catch (Exception exception) {
            throw ApiException.serviceUnavailable("无法创建附件上传授权", exception);
        }
    }

    public AttachmentView completeUpload(long user, CompleteRequest body) {
        if (!storage.storageConfigured()) {
            throw ApiException.serviceUnavailable("附件存储尚未配置");
        }
        AttachmentEntity existing = mapper.findByUpload(user, body.upload_id());
        if (existing != null) return views.views(List.of(existing)).getFirst();

        List<AttachmentMapper.Intent> found = mapper.findIntent(body.upload_id(), user);
        if (found.isEmpty()) {
            if (mapper.completedIntentCount(body.upload_id(), user) > 0) {
                throw ApiException.conflict("附件上传任务已使用，请重新上传");
            }
            throw ApiException.notFound("附件上传任务不存在");
        }
        AttachmentMapper.Intent intent = found.getFirst();
        if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(intent.expires())) {
            throw ApiException.gone("附件上传授权已过期，请重新选择文件");
        }

        String finalKey = AttachmentPolicy.finalObjectKey(user, body.upload_id(), intent.contentType());
        try (var client = storage.storageClient()) {
            HeadObjectResult meta = client.headObject(HeadObjectRequest.newBuilder()
                    .bucket(storage.bucket()).key(intent.objectKey()).build());
            if (meta.contentLength() == null || meta.contentLength() != intent.expectedSize()
                    || meta.contentType() == null || !intent.contentType().equalsIgnoreCase(meta.contentType())) {
                throw ApiException.unprocessable("附件大小或类型与上传授权不一致");
            }
            cleanups.queueCleanupAt(finalKey,
                    OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(Math.max(1, cleanupGraceSeconds)));
            try {
                client.copyObject(storage.encryptObject(CopyObjectRequest.newBuilder()
                        .bucket(storage.bucket()).key(finalKey)
                        .sourceBucket(storage.bucket()).sourceKey(intent.objectKey())
                        .forbidOverwrite("true")
                        .metadataDirective("REPLACE")
                        .contentType(intent.contentType())
                        .cacheControl("private, max-age=300"))
                        .build());
            } catch (com.aliyun.sdk.service.oss2.exceptions.ServiceException conflict) {
                if (conflict.statusCode() != 409 && !"FileAlreadyExists".equals(conflict.errorCode())) {
                    throw conflict;
                }
            }
        } catch (ApiException exception) {
            throw exception;
        } catch (Exception exception) {
            throw ApiException.unprocessable("附件上传未完成或无法读取", exception);
        }

        AttachmentEntity committed;
        try {
            committed = transactions.execute(status -> {
                List<AttachmentMapper.Intent> locked = mapper.lockIntent(body.upload_id(), user);
                if (locked.isEmpty()) return null;
                AttachmentEntity concurrent = mapper.findByUpload(user, body.upload_id());
                if (concurrent != null) {
                    cleanups.dequeue(finalKey);
                    return concurrent;
                }
                AttachmentMapper.Intent current = locked.getFirst();
                if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(current.expires())) {
                    throw ApiException.gone("附件上传授权已过期，请重新选择文件");
                }
                long id = mapper.create(user, body.upload_id(), finalKey, current.fileName(),
                        current.contentType(), current.expectedSize());
                mapper.completeIntent(body.upload_id());
                cleanups.dequeue(finalKey);
                cleanups.queueCleanupAt(current.objectKey(),
                        current.expires().plusSeconds(Math.max(1, cleanupGraceSeconds)));
                return mapper.find(id, user);
            });
        } catch (ApiException exception) {
            deleteQuietly(finalKey);
            throw exception;
        }
        if (committed == null) {
            deleteQuietly(finalKey);
            throw ApiException.conflict("附件上传任务已失效，请重新选择文件");
        }
        return views.views(List.of(committed)).getFirst();
    }

    private static String normalizeType(String value) {
        return value == null ? "" : value.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private void deleteQuietly(String key) {
        try (var client = storage.storageClient()) {
            client.deleteObject(DeleteObjectRequest.newBuilder().bucket(storage.bucket()).key(key).build());
            cleanups.dequeue(key);
        } catch (Exception exception) {
            log.warn("Could not discard superseded attachment object; relying on queued cleanup ({})",
                    exception.getClass().getSimpleName());
        }
    }
}
