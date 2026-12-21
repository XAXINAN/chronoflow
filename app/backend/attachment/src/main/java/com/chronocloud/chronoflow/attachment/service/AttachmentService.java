package com.chronocloud.chronoflow.attachment.service;

import com.aliyun.sdk.service.oss2.models.GetObjectRequest;
import com.aliyun.sdk.service.oss2.models.GetObjectResult;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentCleanupMapper;
import com.chronocloud.chronoflow.attachment.mapper.AttachmentMapper;
import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.attachment.model.AttachmentResponses.ReadUrlResponse;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.io.IOException;
import java.io.OutputStream;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Attachment binding, queueing, preview and read-model orchestration. */
@Service
public class AttachmentService {
    private final AttachmentMapper mapper;
    private final AttachmentCleanupMapper cleanups;
    private final ObjectStore storage;
    private final AttachmentViews views;
    private final AttachmentPreviewTokens previewTokens;

    public AttachmentService(AttachmentMapper mapper, AttachmentCleanupMapper cleanups, ObjectStore storage,
            AttachmentViews views, AttachmentPreviewTokens previewTokens) {
        this.mapper = mapper;
        this.cleanups = cleanups;
        this.storage = storage;
        this.views = views;
        this.previewTokens = previewTokens;
    }

    @Transactional
    public DeleteResponse deleteUnbound(long user, long id) {
        AttachmentEntity attachment = mapper.lock(id, user);
        if (attachment == null) throw ApiException.notFound("附件不存在");
        if (attachment.eventId != null || attachment.todoId != null) {
            throw ApiException.conflict("附件已绑定，请从日程或待办中移除");
        }
        cleanups.queueCleanupAt(attachment.objectKey, OffsetDateTime.now(ZoneOffset.UTC));
        mapper.delete(id, user);
        return new DeleteResponse(true);
    }

    public ReadUrlResponse readUrl(long user, long id) {
        AttachmentEntity attachment = mapper.find(id, user);
        if (attachment == null) throw ApiException.notFound("附件不存在");
        if (!storage.storageConfigured()) throw ApiException.serviceUnavailable("附件存储尚未配置");
        String url = storage.signedReadUrl(attachment.objectKey, null,
                targetDisposition(attachment), readTtl);
        if (url == null) throw ApiException.serviceUnavailable("附件地址暂时不可用");
        String previewPath = AttachmentPolicy.browserPreviewable(attachment.contentType)
                ? "/attachments/preview/" + id + "?token=" + previewTokens.issue(id) : null;
        return new ReadUrlResponse(url,
                OffsetDateTime.now(ZoneOffset.UTC).plusSeconds(readTtl).toString(), previewPath);
    }

    @Value("${ATTACHMENT_READ_URL_TTL_SECONDS:900}") private int readTtl;

    public record PreviewTarget(String objectKey, String contentType, int sizeBytes) {}

    public PreviewTarget preview(long attachmentId, String token) {
        if (!previewTokens.valid(attachmentId, token)) {
            throw ApiException.forbidden("预览链接无效或已过期");
        }
        AttachmentEntity attachment = mapper.findById(attachmentId);
        if (attachment == null) throw ApiException.notFound("附件不存在");
        if (!AttachmentPolicy.browserPreviewable(attachment.contentType)) {
            throw ApiException.unsupportedMediaType("该附件不支持在线预览");
        }
        return new PreviewTarget(attachment.objectKey, attachment.contentType, attachment.sizeBytes);
    }

    public void writePreview(PreviewTarget target, OutputStream output) throws IOException {
        if (!storage.storageConfigured()) throw ApiException.serviceUnavailable("附件存储尚未配置");
        try (var client = storage.storageClient();
             GetObjectResult result = client.getObject(GetObjectRequest.newBuilder()
                     .bucket(storage.bucket()).key(target.objectKey()).build())) {
            result.body().transferTo(output);
        } catch (ApiException exception) {
            throw exception;
        } catch (IOException exception) {
            throw exception;
        } catch (Exception exception) {
            throw ApiException.badGateway("附件读取失败", exception);
        }
    }

    @Transactional
    public void bindToEvent(long user, long eventId, List<Integer> ids) {
        bind(user, eventId, ids, true, OwnerType.EVENT);
    }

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
        if (ids == null) return;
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
        if (locked.size() != requested.size()) throw ApiException.unprocessable("附件不存在或已失效");
        Map<Long, AttachmentEntity> byId = new LinkedHashMap<>();
        locked.forEach(item -> byId.put(item.id, item));
        for (Long id : requested) {
            AttachmentEntity attachment = byId.get(id);
            if (attachment == null) throw ApiException.unprocessable("附件不存在或已失效");
            Long boundOwner = type == OwnerType.EVENT ? attachment.eventId : attachment.todoId;
            Long otherOwner = type == OwnerType.EVENT ? attachment.todoId : attachment.eventId;
            if (otherOwner != null) throw ApiException.unprocessable("附件已绑定到其他内容");
            if (boundOwner == null) {
                int updated = type == OwnerType.EVENT
                        ? mapper.bindEvent(attachment.id, user, ownerId)
                        : mapper.bindTodo(attachment.id, user, ownerId);
                if (updated == 0) throw ApiException.unprocessable("附件已绑定到其他内容");
            } else if (boundOwner != ownerId) {
                throw ApiException.unprocessable("附件已绑定到其他内容");
            }
        }
    }

    public List<AttachmentView> viewsForEvent(long user, long eventId) {
        return views.views(mapper.forEvent(user, eventId));
    }

    public List<AttachmentView> viewsForTodo(long user, long todoId) {
        return views.views(mapper.forTodo(user, todoId));
    }

    public Map<Long, List<AttachmentView>> viewsForEvents(long user, List<Long> eventIds) {
        if (eventIds == null || eventIds.isEmpty()) return Map.of();
        return views.viewsByOwner(mapper.forEvents(user, eventIds), true);
    }

    public Map<Long, List<AttachmentView>> viewsForTodos(long user, List<Long> todoIds) {
        if (todoIds == null || todoIds.isEmpty()) return Map.of();
        return views.viewsByOwner(mapper.forTodos(user, todoIds), false);
    }

    @Transactional
    public void queueForEvent(long user, long eventId) {
        queueAll(mapper.keysForEvent(user, eventId));
    }

    @Transactional
    public void queueForTodo(long user, long todoId) {
        queueAll(mapper.keysForTodo(user, todoId));
    }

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

    private String targetDisposition(AttachmentEntity attachment) {
        if (AttachmentPolicy.isImage(attachment.contentType)
                || AttachmentPolicy.browserPreviewable(attachment.contentType)) {
            return "inline";
        }
        return AttachmentPolicy.contentDisposition(attachment.fileName);
    }

    private static List<Long> normalizeIds(List<Integer> ids) {
        if (ids.size() > AttachmentPolicy.MAX_PER_ITEM) {
            throw ApiException.unprocessable("每条日程或待办最多 5 个附件");
        }
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        for (Integer id : ids) {
            if (id == null || id <= 0) throw ApiException.unprocessable("附件 ID 无效");
            if (!unique.add(id.longValue())) throw ApiException.unprocessable("附件 ID 不能重复");
        }
        return List.copyOf(unique);
    }
}
