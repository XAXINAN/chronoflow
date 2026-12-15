package com.chronocloud.chronoflow.attachment.service;

import com.aliyun.sdk.service.oss2.PresignOptions;
import com.aliyun.sdk.service.oss2.models.CopyObjectRequest;
import com.aliyun.sdk.service.oss2.models.DeleteObjectRequest;
import com.aliyun.sdk.service.oss2.models.GetObjectRequest;
import com.aliyun.sdk.service.oss2.models.GetObjectResult;
import com.aliyun.sdk.service.oss2.models.HeadObjectRequest;
import com.aliyun.sdk.service.oss2.models.HeadObjectResult;
import com.aliyun.sdk.service.oss2.models.PutObjectRequest;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentMapper;
import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.CompleteRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentRequests.UploadRequest;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.auth.service.ProfileDataService;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Presigned attachment upload, binding and signed-read orchestration.
 *
 * <p>Uploads land on a staging key. After a HEAD check verifies size and
 * content type, the service copies the object server-side to a final key and
 * records an unbound row. Only then can an event/todo save bind it. A
 * compensation cleanup row protects the copied object until the row commits,
 * and the staging key is deleted after its presigned PUT expires.</p>
 */
@org.springframework.stereotype.Service
public class AttachmentService {
    private static final Logger log = LoggerFactory.getLogger(AttachmentService.class);

    private final AttachmentMapper mapper;
    private final AttachmentCleanupMapper cleanups;
    private final ProfileDataService storage;
    private final TransactionTemplate transactions;

    @Value("${ATTACHMENT_UPLOAD_URL_TTL_SECONDS:300}") private int ttl;
    @Value("${ATTACHMENT_READ_URL_TTL_SECONDS:900}") private int readTtl;
    @Value("${ATTACHMENT_MAX_BYTES:15728640}") private int maxBytes;
    @Value("${ATTACHMENT_MAX_ACTIVE_UPLOADS:20}") private int maxActiveUploads;
    @Value("${ATTACHMENT_CLEANUP_GRACE_SECONDS:60}") private int cleanupGraceSeconds;
    @Value("${ATTACHMENT_PREVIEW_TOKEN_TTL_SECONDS:300}") private int previewTtl;
    @Value("${chronoflow.jwt-secret:}") private String previewSecret;

    public AttachmentService(AttachmentMapper mapper, AttachmentCleanupMapper cleanups,
            ProfileDataService storage, PlatformTransactionManager manager) {
        this.mapper = mapper;
        this.cleanups = cleanups;
        this.storage = storage;
        this.transactions = new TransactionTemplate(manager);
    }

    // ---------------------------------------------------------------- upload

    public Map<String, Object> startUpload(long user, UploadRequest body) {
        if (!storage.storageConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "附件存储尚未配置");
        }
        String contentType = normalizeType(body.content_type());
        if (!AttachmentPolicy.allowed(contentType)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                    "仅支持 JPG/PNG/WebP 图片、PDF、Word、Excel、PowerPoint 或文本文件");
        }
        if (!AttachmentPolicy.validSize(body.size_bytes(), maxBytes)) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "附件不能超过 15MB");
        }
        String fileName = AttachmentPolicy.sanitizeFileName(body.file_name());
        if (fileName == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件名称无效");
        }
        if (mapper.activeIntentCount(user) >= Math.max(1, maxActiveUploads)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "待完成的上传过多，请稍后再试");
        }
        String id = UUID.randomUUID().toString();
        String stagingKey = AttachmentPolicy.stagingObjectKey(user, id);
        OffsetDateTime expiry = OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(Math.max(60, ttl));
        try (var client = storage.storageClient()) {
            var request = PutObjectRequest.newBuilder().bucket(storage.bucket()).key(stagingKey)
                    .contentType(contentType).contentLength(body.size_bytes()).build();
            var signed = client.presign(request,
                    PresignOptions.newBuilder().expiration(Duration.ofSeconds(Math.max(60, ttl))).build());
            Map<String, String> headers = new LinkedHashMap<>(signed.signedHeaders().orElse(Map.of()));
            headers.putIfAbsent("Content-Type", contentType);
            mapper.createIntent(id, user, stagingKey, fileName, contentType, body.size_bytes(), expiry);
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("upload_id", id);
            response.put("upload_url", signed.url());
            response.put("method", "PUT");
            response.put("headers", headers);
            response.put("expires_at", expiry.toString());
            response.put("max_bytes", maxBytes);
            return response;
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "无法创建附件上传授权", exception);
        }
    }

    public AttachmentView completeUpload(long user, CompleteRequest body) {
        if (!storage.storageConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "附件存储尚未配置");
        }
        AttachmentEntity existing = mapper.findByUpload(user, body.upload_id());
        if (existing != null) return views(List.of(existing)).getFirst();

        List<AttachmentMapper.Intent> found = mapper.findIntent(body.upload_id(), user);
        if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "附件上传任务不存在");
        AttachmentMapper.Intent intent = found.getFirst();
        if (OffsetDateTime.now(ZoneOffset.UTC).isAfter(intent.expires())) {
            throw new ResponseStatusException(HttpStatus.GONE, "附件上传授权已过期，请重新选择文件");
        }

        String finalKey = AttachmentPolicy.finalObjectKey(user, body.upload_id(), intent.contentType());
        try (var client = storage.storageClient()) {
            HeadObjectResult meta = client.headObject(HeadObjectRequest.newBuilder()
                    .bucket(storage.bucket()).key(intent.objectKey()).build());
            if (meta.contentLength() == null || meta.contentLength() != intent.expectedSize()
                    || meta.contentType() == null || !intent.contentType().equalsIgnoreCase(meta.contentType())) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件大小或类型与上传授权不一致");
            }
            // Compensation marker: if the transaction below never commits, the
            // copied final object is removed by the cleanup job. The grace
            // period keeps cleanup away until the short commit has had time to
            // dequeue this row, so a just-bound object is never raced.
            cleanups.queueCleanupAt(finalKey,
                    OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(Math.max(1, cleanupGraceSeconds)));
            try {
                client.copyObject(CopyObjectRequest.newBuilder()
                        .bucket(storage.bucket()).key(finalKey)
                        .sourceBucket(storage.bucket()).sourceKey(intent.objectKey())
                        .forbidOverwrite("true")
                        .metadataDirective("REPLACE")
                        .contentType(intent.contentType())
                        .cacheControl("private, max-age=300")
                        .build());
            } catch (com.aliyun.sdk.service.oss2.exceptions.ServiceException conflict) {
                // A concurrent complete already created the final object; the
                // transaction below returns that attachment idempotently.
                if (conflict.statusCode() != 409 && !"FileAlreadyExists".equals(conflict.errorCode())) {
                    throw conflict;
                }
            }
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件上传未完成或无法读取", exception);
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
                    throw new ResponseStatusException(HttpStatus.GONE, "附件上传授权已过期，请重新选择文件");
                }
                long id = mapper.create(user, body.upload_id(), finalKey, current.fileName(),
                        current.contentType(), current.expectedSize());
                mapper.completeIntent(body.upload_id());
                cleanups.dequeue(finalKey);
                cleanups.queueCleanupAt(current.objectKey(),
                        current.expires().plusSeconds(Math.max(1, cleanupGraceSeconds)));
                return mapper.find(id, user);
            });
        } catch (ResponseStatusException exception) {
            deleteQuietly(finalKey);
            throw exception;
        }
        if (committed == null) {
            deleteQuietly(finalKey);
            throw new ResponseStatusException(HttpStatus.CONFLICT, "附件上传任务已失效，请重新选择文件");
        }
        return views(List.of(committed)).getFirst();
    }

    // ------------------------------------------------------------ management

    @Transactional
    public Map<String, Boolean> deleteUnbound(long user, long id) {
        AttachmentEntity attachment = mapper.lock(id, user);
        if (attachment == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "附件不存在");
        if (attachment.eventId != null || attachment.todoId != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "附件已绑定，请从日程或待办中移除");
        }
        cleanups.queueCleanupAt(attachment.objectKey, OffsetDateTime.now(ZoneOffset.UTC));
        mapper.delete(id, user);
        return Map.of("deleted", true);
    }

    public Map<String, Object> readUrl(long user, long id) {
        AttachmentEntity attachment = mapper.find(id, user);
        if (attachment == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "附件不存在");
        if (!storage.storageConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "附件存储尚未配置");
        }
        // The bucket rejects response-content-type overrides. The stored type is
        // already whitelisted, and documents still download via disposition.
        String url = storage.signedReadUrl(attachment.objectKey, null,
                targetDisposition(attachment), readTtl);
        if (url == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "附件地址暂时不可用");
        }
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("url", url);
        response.put("expires_at", OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(readTtl).toString());
        if (AttachmentPolicy.browserPreviewable(attachment.contentType)) {
            response.put("preview_path", "/attachments/preview/" + id + "?token=" + previewToken(id));
        }
        return response;
    }

    /**
     * The bucket's default domain forces downloads, so PDF/text previews are
     * streamed by us with {@code Content-Disposition: inline}. The unguessable
     * token is bound to the attachment and expires quickly, like the OSS URL.
     */
    public record PreviewTarget(String objectKey, String contentType, int sizeBytes) {}

    public String previewToken(long attachmentId) {
        long expires = Instant.now().getEpochSecond() + Math.max(60, previewTtl);
        String payload = attachmentId + "." + expires;
        return payload + "." + signPreview(payload);
    }

    public PreviewTarget preview(long attachmentId, String token) {
        if (!validPreviewToken(attachmentId, token)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "预览链接无效或已过期");
        }
        AttachmentEntity attachment = mapper.findById(attachmentId);
        if (attachment == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "附件不存在");
        if (!AttachmentPolicy.browserPreviewable(attachment.contentType)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "该附件不支持在线预览");
        }
        return new PreviewTarget(attachment.objectKey, attachment.contentType, attachment.sizeBytes);
    }

    public void writePreview(PreviewTarget target, OutputStream output) throws IOException {
        if (!storage.storageConfigured()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "附件存储尚未配置");
        }
        try (var client = storage.storageClient();
             GetObjectResult result = client.getObject(GetObjectRequest.newBuilder()
                     .bucket(storage.bucket()).key(target.objectKey()).build())) {
            result.body().transferTo(output);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (IOException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "附件读取失败", exception);
        }
    }

    private String signPreview(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(previewSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("Could not sign preview token", exception);
        }
    }

    private boolean validPreviewToken(long attachmentId, String token) {
        if (token == null) return false;
        String[] parts = token.split("\\.");
        if (parts.length != 3 || !String.valueOf(attachmentId).equals(parts[0])) return false;
        long expires;
        try {
            expires = Long.parseLong(parts[1]);
        } catch (NumberFormatException exception) {
            return false;
        }
        if (Instant.now().getEpochSecond() > expires) return false;
        byte[] expected = signPreview(parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII);
        return MessageDigest.isEqual(expected, parts[2].getBytes(StandardCharsets.US_ASCII));
    }

    // --------------------------------------------------------------- binding

    @Transactional
    public void bindToEvent(long user, long eventId, List<Integer> ids) {
        bind(user, eventId, ids, true, OwnerType.EVENT);
    }

    /** Create path: bind the listed uploads without touching anything else. */
    @Transactional
    public void bindNewEvent(long user, long eventId, List<Integer> ids) {
        bind(user, eventId, ids, false, OwnerType.EVENT);
    }

    @Transactional
    public void bindToTodo(long user, long todoId, List<Integer> ids) {
        bind(user, todoId, ids, true, OwnerType.TODO);
    }

    @Transactional
    public void bindNewTodo(long user, long todoId, List<Integer> ids) {
        bind(user, todoId, ids, false, OwnerType.TODO);
    }

    private enum OwnerType { EVENT, TODO }

    private void bind(long user, long ownerId, List<Integer> ids, boolean replace, OwnerType type) {
        if (ids == null) return; // PUT/PATCH without the field keeps existing attachments.
        List<Long> requested = normalizeIds(ids);
        if (replace) {
            Set<Long> keep = new HashSet<>(requested);
            List<AttachmentEntity> current = type == OwnerType.EVENT
                    ? mapper.forEvent(user, ownerId) : mapper.forTodo(user, ownerId);
            for (AttachmentEntity attachment : current) {
                if (!keep.contains(attachment.id)) removeAttachment(attachment);
            }
        }
        if (requested.isEmpty()) return;
        List<AttachmentEntity> locked = mapper.lockAll(user, requested);
        if (locked.size() != requested.size()) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件不存在或已失效");
        }
        Map<Long, AttachmentEntity> byId = new LinkedHashMap<>();
        locked.forEach(item -> byId.put(item.id, item));
        for (Long id : requested) {
            AttachmentEntity attachment = byId.get(id);
            if (attachment == null) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件不存在或已失效");
            }
            Long boundOwner = type == OwnerType.EVENT ? attachment.eventId : attachment.todoId;
            Long otherOwner = type == OwnerType.EVENT ? attachment.todoId : attachment.eventId;
            if (otherOwner != null) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件已绑定到其他内容");
            }
            if (boundOwner == null) {
                int updated = type == OwnerType.EVENT
                        ? mapper.bindEvent(attachment.id, user, ownerId)
                        : mapper.bindTodo(attachment.id, user, ownerId);
                if (updated == 0) {
                    throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件已绑定到其他内容");
                }
            } else if (boundOwner != ownerId) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件已绑定到其他内容");
            }
        }
    }

    // --------------------------------------------------------------- views

    public List<AttachmentView> viewsForEvent(long user, long eventId) {
        return views(mapper.forEvent(user, eventId));
    }

    public List<AttachmentView> viewsForTodo(long user, long todoId) {
        return views(mapper.forTodo(user, todoId));
    }

    public Map<Long, List<AttachmentView>> viewsForEvents(long user, List<Long> eventIds) {
        if (eventIds == null || eventIds.isEmpty()) return Map.of();
        return viewsByOwner(mapper.forEvents(user, eventIds), true);
    }

    public Map<Long, List<AttachmentView>> viewsForTodos(long user, List<Long> todoIds) {
        if (todoIds == null || todoIds.isEmpty()) return Map.of();
        return viewsByOwner(mapper.forTodos(user, todoIds), false);
    }

    private List<AttachmentView> views(List<AttachmentEntity> attachments) {
        if (attachments.isEmpty()) return List.of();
        List<ProfileDataService.ReadTarget> targets = new ArrayList<>(attachments.size());
        for (AttachmentEntity attachment : attachments) {
            targets.add(new ProfileDataService.ReadTarget(attachment.objectKey,
                    null, targetDisposition(attachment)));
        }
        Map<String, String> urls = storage.signedReadUrls(targets, readTtl);
        return attachments.stream().map(item -> view(item, urls.get(item.objectKey))).toList();
    }

    private Map<Long, List<AttachmentView>> viewsByOwner(List<AttachmentEntity> attachments, boolean event) {
        if (attachments.isEmpty()) return Map.of();
        List<ProfileDataService.ReadTarget> targets = new ArrayList<>(attachments.size());
        for (AttachmentEntity attachment : attachments) {
            targets.add(new ProfileDataService.ReadTarget(attachment.objectKey,
                    null, targetDisposition(attachment)));
        }
        Map<String, String> urls = storage.signedReadUrls(targets, readTtl);
        Map<Long, List<AttachmentView>> grouped = new LinkedHashMap<>();
        for (AttachmentEntity attachment : attachments) {
            Long owner = event ? attachment.eventId : attachment.todoId;
            if (owner == null) continue;
            grouped.computeIfAbsent(owner, key -> new ArrayList<>())
                    .add(view(attachment, urls.get(attachment.objectKey)));
        }
        return grouped;
    }

    private AttachmentView view(AttachmentEntity attachment, String url) {
        return new AttachmentView(attachment.id, attachment.fileName, attachment.contentType,
                attachment.sizeBytes, AttachmentPolicy.isImage(attachment.contentType), url, attachment.createdAt);
    }

    // -------------------------------------------------------------- deletion

    /** Queues objects before the owner row (and cascaded attachment rows) is deleted. */
    @Transactional
    public void queueForEvent(long user, long eventId) {
        queueAll(mapper.keysForEvent(user, eventId));
    }

    @Transactional
    public void queueForTodo(long user, long todoId) {
        queueAll(mapper.keysForTodo(user, todoId));
    }

    /** Account deletion: queue every object before rows disappear. */
    @Transactional
    public void deleteAllForUser(long user) {
        queueAll(mapper.keysForUser(user));
        queueAll(mapper.pendingIntentKeys(user));
        mapper.deleteForUser(user);
        mapper.deleteIntentsForUser(user);
    }

    private void queueAll(List<String> keys) {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        for (String key : keys) {
            if (key != null && !key.isBlank()) cleanups.queueCleanupAt(key, now);
        }
    }

    private void removeAttachment(AttachmentEntity attachment) {
        cleanups.queueCleanupAt(attachment.objectKey, OffsetDateTime.now(ZoneOffset.UTC));
        mapper.delete(attachment.id, attachment.userId);
    }

    // --------------------------------------------------------------- helpers

    private String targetDisposition(AttachmentEntity attachment) {
        if (AttachmentPolicy.isImage(attachment.contentType)
                || AttachmentPolicy.browserPreviewable(attachment.contentType)) {
            return "inline";
        }
        return AttachmentPolicy.contentDisposition(attachment.fileName);
    }

    private static String normalizeType(String value) {
        return value == null ? "" : value.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private static List<Long> normalizeIds(List<Integer> ids) {
        if (ids.size() > AttachmentPolicy.MAX_PER_ITEM) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "每条日程或待办最多 5 个附件");
        }
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        for (Integer id : ids) {
            if (id == null || id <= 0) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件 ID 无效");
            }
            if (!unique.add(id.longValue())) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件 ID 不能重复");
            }
        }
        return List.copyOf(unique);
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
