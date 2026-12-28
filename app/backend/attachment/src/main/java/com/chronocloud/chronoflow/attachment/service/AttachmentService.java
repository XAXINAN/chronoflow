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
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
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
    private final List<AttachmentAccessChecker> accessCheckers;

    public AttachmentService(AttachmentMapper mapper, AttachmentCleanupMapper cleanups, ObjectStore storage,
            AttachmentViews views, AttachmentPreviewTokens previewTokens,
            List<AttachmentAccessChecker> accessCheckers) {
        this.mapper = mapper;
        this.cleanups = cleanups;
        this.storage = storage;
        this.views = views;
        this.previewTokens = previewTokens;
        this.accessCheckers = accessCheckers == null ? List.of() : List.copyOf(accessCheckers);
    }

    @Transactional
    public DeleteResponse deleteUnbound(long user, long id) {
        AttachmentEntity attachment = mapper.lock(id, user);
        if (attachment == null) throw ApiException.notFound("附件不存在");
        if (mapper.isAttachmentReferenced(id)) {
            throw ApiException.conflict("附件已绑定，请从日程或待办中移除");
        }
        cleanups.queueCleanupAt(attachment.objectKey, OffsetDateTime.now(ZoneOffset.UTC));
        mapper.delete(id, user);
        return new DeleteResponse(true);
    }

    public ReadUrlResponse readUrl(long user, long id) {
        AttachmentEntity attachment;
        if (mapper.isGroupAttachment(id)) {
            if (accessCheckers.stream().noneMatch(checker -> checker.canRead(user, id))) {
                throw ApiException.notFound("附件不存在");
            }
            attachment = mapper.findById(id);
        } else {
            attachment = mapper.find(id, user);
            if (attachment == null && accessCheckers.stream().anyMatch(checker -> checker.canRead(user, id))) {
                attachment = mapper.findById(id);
            }
        }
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

    @Transactional
    public void bindNewGroupEvent(long user, long eventId, List<Integer> ids) {
        bindGroupEventSeries(user, eventId, ids == null ? null : normalizeIds(ids), false, null);
    }

    @Transactional
    public void bindToGroupEventSeries(long user, long eventId, List<Integer> ids) {
        bindGroupEventSeries(user, eventId, ids == null ? null : normalizeIds(ids), true, null);
    }

    @Transactional
    public void bindFollowingGroupEvent(long user, long sourceEventId, long eventId, List<Integer> ids) {
        List<Long> requested = ids == null
                ? mapper.attachmentIdsForGroupEventSeries(sourceEventId)
                : normalizeIds(ids);
        bindGroupEventSeries(user, eventId, requested, false, sourceEventId);
    }

    @Transactional
    public void replaceGroupEventSeries(long user, long eventId, List<Integer> ids) {
        if (ids == null) {
            // 更新整个系列但未提交附件字段：保留系列附件，只清理随单次例外一起失效的覆盖链接。
            clearGroupEventOccurrenceLinks(eventId);
            return;
        }
        List<Long> requested = normalizeIds(ids);
        List<AttachmentEntity> requestedAttachments = validateGroupEventAttachments(user, eventId, requested, null);
        requireGroupAttachmentBudget(List.of(), requestedAttachments);
        List<AttachmentEntity> removed = new ArrayList<>(mapper.forGroupEventLinks(List.of(eventId)));
        mapper.clearGroupEventLinks(eventId);
        linkGroupEventAttachments(eventId, null, requested);
        pruneIfUnreferenced(removed);
    }

    @Transactional
    public void bindToGroupEventOccurrence(long user, long eventId, LocalDate date, List<Integer> ids) {
        if (ids == null) return;
        if (date == null) throw ApiException.unprocessable("请提供日程发生日期");
        List<Long> requested = normalizeIds(ids);
        List<AttachmentEntity> requestedAttachments = validateGroupEventAttachments(user, eventId, requested, null);
        List<AttachmentEntity> retained = mapper.forGroupEventLinks(List.of(eventId)).stream()
                .filter(item -> item.occurrenceDate == null || !date.equals(item.occurrenceDate)).toList();
        requireGroupAttachmentBudget(retained, requestedAttachments);
        List<AttachmentEntity> current = mapper.forGroupEventOccurrence(eventId, date);
        mapper.deleteGroupEventOccurrenceLinks(eventId, date);
        linkGroupEventAttachments(eventId, date, requested);
        pruneIfUnreferenced(current);
    }

    @Transactional
    public void bindToGroupTodo(long user, long todoId, List<Integer> ids) {
        bindGroupTodo(user, todoId, ids, true);
    }

    @Transactional
    public void bindNewGroupTodo(long user, long todoId, List<Integer> ids) {
        bindGroupTodo(user, todoId, ids, false);
    }

    private enum OwnerType { EVENT, TODO }

    private void bindGroupEventSeries(long user, long eventId, List<Long> requested, boolean replace,
                                      Long allowedOtherEventId) {
        if (requested == null) return;
        List<AttachmentEntity> requestedAttachments = validateGroupEventAttachments(
                user, eventId, requested, allowedOtherEventId);
        List<AttachmentEntity> retained = replace
                ? mapper.forGroupEventLinks(List.of(eventId)).stream()
                        .filter(item -> item.occurrenceDate != null).toList()
                : List.of();
        requireGroupAttachmentBudget(retained, requestedAttachments);
        List<AttachmentEntity> current = replace ? mapper.forGroupEventSeries(eventId) : List.of();
        if (replace) mapper.clearGroupEventSeriesLinks(eventId);
        linkGroupEventAttachments(eventId, null, requested);
        pruneIfUnreferenced(current);
    }

    private List<AttachmentEntity> validateGroupEventAttachments(long user, long eventId, List<Long> requested,
                                                                  Long allowedOtherEventId) {
        if (requested.isEmpty()) return List.of();
        List<AttachmentEntity> locked = mapper.lockAllByIds(requested);
        if (locked.size() != requested.size()) throw ApiException.unprocessable("附件不存在或已失效");
        Map<Long, AttachmentEntity> byId = new LinkedHashMap<>();
        locked.forEach(item -> byId.put(item.id, item));
        for (Long id : requested) {
            AttachmentEntity attachment = byId.get(id);
            if (attachment == null) throw ApiException.unprocessable("附件不存在或已失效");
            List<Long> linkedEvents = mapper.listGroupEventIdsForAttachment(attachment.id);
            boolean linkedToOtherEvent = linkedEvents.stream().anyMatch(linked -> linked != eventId
                    && (allowedOtherEventId == null || linked.longValue() != allowedOtherEventId));
            if (attachment.eventId != null || attachment.todoId != null
                    || attachment.groupTodoId != null || linkedToOtherEvent) {
                throw ApiException.unprocessable("附件已绑定到其他内容");
            }
            boolean linkedToAllowedSource = allowedOtherEventId != null
                    && linkedEvents.stream().anyMatch(linked -> linked.longValue() == allowedOtherEventId);
            if (!linkedEvents.contains(eventId) && !linkedToAllowedSource) {
                if (attachment.userId == null || attachment.userId != user) {
                    throw ApiException.unprocessable("只能使用自己上传的附件");
                }
            }
        }
        return locked;
    }

    private void requireGroupAttachmentBudget(Collection<AttachmentEntity> retained,
                                              Collection<AttachmentEntity> requested) {
        Map<Long, AttachmentEntity> unique = new LinkedHashMap<>();
        if (retained != null) {
            for (AttachmentEntity attachment : retained) {
                if (attachment != null && attachment.id != null) unique.put(attachment.id, attachment);
            }
        }
        if (requested != null) {
            for (AttachmentEntity attachment : requested) {
                if (attachment != null && attachment.id != null) unique.put(attachment.id, attachment);
            }
        }
        long totalBytes = 0;
        for (AttachmentEntity attachment : unique.values()) {
            if (attachment.sizeBytes != null) totalBytes += attachment.sizeBytes;
        }
        if (totalBytes > AttachmentPolicy.MAX_GROUP_TOTAL_BYTES) {
            throw ApiException.unprocessable("群日程或群待办的附件总大小不能超过 50MB");
        }
    }

    private void linkGroupEventAttachments(long eventId, LocalDate date, List<Long> requested) {
        for (int position = 0; position < requested.size(); position += 1) {
            mapper.linkGroupEvent(eventId, date, requested.get(position), position);
        }
    }

    private void bindGroupTodo(long user, long todoId, List<Integer> ids, boolean replace) {
        if (ids == null) return;
        List<Long> requested = normalizeIds(ids);
        List<AttachmentEntity> locked = requested.isEmpty() ? List.of() : mapper.lockAllByIds(requested);
        if (locked.size() != requested.size()) throw ApiException.unprocessable("附件不存在或已失效");
        requireGroupAttachmentBudget(replace ? List.of() : mapper.forGroupTodo(todoId), locked);
        Map<Long, AttachmentEntity> byId = new LinkedHashMap<>();
        locked.forEach(item -> byId.put(item.id, item));
        for (Long id : requested) {
            AttachmentEntity attachment = byId.get(id);
            if (attachment == null) throw ApiException.unprocessable("附件不存在或已失效");
            if (attachment.eventId != null || attachment.todoId != null
                    || mapper.hasGroupEventLinks(attachment.id)) {
                throw ApiException.unprocessable("附件已绑定到其他内容");
            }
            if (attachment.groupTodoId != null && attachment.groupTodoId != todoId) {
                throw ApiException.unprocessable("附件已绑定到其他内容");
            }
            if (attachment.groupTodoId == null) {
                if (attachment.userId == null || attachment.userId != user) {
                    throw ApiException.unprocessable("只能使用自己上传的附件");
                }
                if (mapper.bindGroupTodo(attachment.id, todoId) == 0) {
                    throw ApiException.unprocessable("附件已绑定到其他内容");
                }
            }
        }
        if (replace) {
            Set<Long> keep = new HashSet<>(requested);
            for (AttachmentEntity attachment : mapper.forGroupTodo(todoId)) {
                if (!keep.contains(attachment.id)) removeAttachment(attachment);
            }
        }
    }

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
            if (otherOwner != null || attachment.groupTodoId != null
                    || mapper.hasGroupEventLinks(attachment.id)) {
                throw ApiException.unprocessable("附件已绑定到其他内容");
            }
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

    public AttachmentViews.GroupEventAttachmentSet viewsForGroupEvent(long eventId) {
        return views.viewsByGroupEventLinks(mapper.forGroupEventLinks(List.of(eventId)))
                .getOrDefault(eventId, AttachmentViews.GroupEventAttachmentSet.EMPTY);
    }

    public List<AttachmentView> viewsForGroupEventSeries(long eventId) {
        return views.views(mapper.forGroupEventSeries(eventId));
    }

    public List<AttachmentView> viewsForGroupEventOccurrence(long eventId, LocalDate date) {
        return views.views(mapper.forGroupEventOccurrence(eventId, date));
    }

    public List<AttachmentView> viewsForGroupTodo(long todoId) {
        return views.views(mapper.forGroupTodo(todoId));
    }

    public Map<Long, AttachmentViews.GroupEventAttachmentSet> viewsForGroupEvents(List<Long> eventIds) {
        if (eventIds == null || eventIds.isEmpty()) return Map.of();
        return views.viewsByGroupEventLinks(mapper.forGroupEventLinks(eventIds));
    }

    public Map<Long, List<AttachmentView>> viewsForGroupTodos(List<Long> todoIds) {
        if (todoIds == null || todoIds.isEmpty()) return Map.of();
        return views.viewsByGroupTodo(mapper.forGroupTodos(todoIds));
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
    public void queueForGroupEvent(long eventId) {
        List<AttachmentEntity> linked = mapper.forGroupEventLinks(List.of(eventId));
        mapper.clearGroupEventLinks(eventId);
        pruneIfUnreferenced(linked);
    }

    @Transactional
    public void clearGroupEventOccurrenceLinks(long eventId) {
        List<AttachmentEntity> removed = mapper.forGroupEventLinks(List.of(eventId)).stream()
                .filter(item -> item.occurrenceDate != null).toList();
        mapper.clearGroupEventOccurrenceLinks(eventId);
        pruneIfUnreferenced(removed);
    }

    @Transactional
    public void deleteGroupEventOccurrenceLinks(long eventId, LocalDate date) {
        if (date == null) throw ApiException.unprocessable("请提供日程发生日期");
        List<AttachmentEntity> removed = mapper.forGroupEventOccurrence(eventId, date);
        mapper.deleteGroupEventOccurrenceLinks(eventId, date);
        pruneIfUnreferenced(removed);
    }

    @Transactional
    public void clearGroupEventOccurrenceLinksFrom(long eventId, LocalDate date) {
        if (date == null) throw ApiException.unprocessable("请提供日程发生日期");
        List<AttachmentEntity> removed = mapper.forGroupEventLinks(List.of(eventId)).stream()
                .filter(item -> item.occurrenceDate != null && !item.occurrenceDate.isBefore(date)).toList();
        mapper.deleteGroupEventOccurrenceLinksFrom(eventId, date);
        pruneIfUnreferenced(removed);
    }

    @Transactional
    public void queueForGroupTodo(long todoId) {
        queueAll(mapper.keysForGroupTodo(todoId));
    }

    @Transactional
    public void queueObjectKey(String objectKey) {
        if (objectKey != null && !objectKey.isBlank()) {
            cleanups.queueCleanupAt(objectKey, OffsetDateTime.now(ZoneOffset.UTC));
        }
    }

    /** Detaches an unbound image attachment and returns its object key for a group avatar. */
    @Transactional
    public String claimUnboundImage(long user, long attachmentId) {
        AttachmentEntity attachment = mapper.lock(attachmentId, user);
        if (attachment == null) throw ApiException.notFound("附件不存在");
        if (mapper.isAttachmentReferenced(attachmentId)) {
            throw ApiException.conflict("附件已绑定，不能设为群头像");
        }
        if (!AttachmentPolicy.isImage(attachment.contentType)) {
            throw ApiException.unprocessable("群头像只能使用 JPG、PNG 或 WebP 图片");
        }
        int deleted = mapper.delete(attachment.id, user);
        if (deleted == 0) throw ApiException.conflict("附件已失效，请重新上传");
        return attachment.objectKey;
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

    private void pruneIfUnreferenced(List<AttachmentEntity> candidates) {
        Set<Long> seen = new HashSet<>();
        for (AttachmentEntity attachment : candidates) {
            if (attachment == null || attachment.id == null || !seen.add(attachment.id)) continue;
            if (!mapper.isAttachmentReferenced(attachment.id)) removeAttachment(attachment);
        }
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
            throw ApiException.unprocessable("每条内容和待办最多 5 个附件");
        }
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        for (Integer id : ids) {
            if (id == null || id <= 0) throw ApiException.unprocessable("附件 ID 无效");
            if (!unique.add(id.longValue())) throw ApiException.unprocessable("附件 ID 不能重复");
        }
        return List.copyOf(unique);
    }
}
