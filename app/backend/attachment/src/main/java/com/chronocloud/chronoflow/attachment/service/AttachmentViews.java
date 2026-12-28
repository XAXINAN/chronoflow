package com.chronocloud.chronoflow.attachment.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Builds attachment read views with short-lived signed object URLs. */
@Component
public class AttachmentViews {
    private final ObjectStore storage;
    @Value("${ATTACHMENT_READ_URL_TTL_SECONDS:900}") private int readTtl;

    public AttachmentViews(ObjectStore storage) {
        this.storage = storage;
    }

    public List<AttachmentView> views(List<AttachmentEntity> attachments) {
        if (attachments.isEmpty()) return List.of();
        List<ObjectStore.ReadTarget> targets = new ArrayList<>(attachments.size());
        for (AttachmentEntity attachment : attachments) {
            targets.add(new ObjectStore.ReadTarget(attachment.objectKey, null, targetDisposition(attachment)));
        }
        Map<String, String> urls = storage.signedReadUrls(targets, readTtl);
        return attachments.stream().map(item -> view(item, urls.get(item.objectKey))).toList();
    }

    public Map<Long, List<AttachmentView>> viewsByOwner(List<AttachmentEntity> attachments, boolean event) {
        if (attachments.isEmpty()) return Map.of();
        List<ObjectStore.ReadTarget> targets = new ArrayList<>(attachments.size());
        for (AttachmentEntity attachment : attachments) {
            targets.add(new ObjectStore.ReadTarget(attachment.objectKey, null, targetDisposition(attachment)));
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

    public Map<Long, List<AttachmentView>> viewsByGroupTodo(List<AttachmentEntity> attachments) {
        if (attachments.isEmpty()) return Map.of();
        List<ObjectStore.ReadTarget> targets = new ArrayList<>(attachments.size());
        for (AttachmentEntity attachment : attachments) {
            targets.add(new ObjectStore.ReadTarget(attachment.objectKey, null, targetDisposition(attachment)));
        }
        Map<String, String> urls = storage.signedReadUrls(targets, readTtl);
        Map<Long, List<AttachmentView>> grouped = new LinkedHashMap<>();
        for (AttachmentEntity attachment : attachments) {
            Long owner = attachment.groupTodoId;
            if (owner == null) continue;
            grouped.computeIfAbsent(owner, key -> new ArrayList<>())
                    .add(view(attachment, urls.get(attachment.objectKey)));
        }
        return grouped;
    }

    public Map<Long, GroupEventAttachmentSet> viewsByGroupEventLinks(List<AttachmentEntity> attachments) {
        if (attachments.isEmpty()) return Map.of();
        List<ObjectStore.ReadTarget> targets = new ArrayList<>(attachments.size());
        for (AttachmentEntity attachment : attachments) {
            targets.add(new ObjectStore.ReadTarget(attachment.objectKey, null, targetDisposition(attachment)));
        }
        Map<String, String> urls = storage.signedReadUrls(targets, readTtl);
        Map<Long, List<AttachmentView>> series = new LinkedHashMap<>();
        Map<Long, Map<LocalDate, List<AttachmentView>>> occurrences = new LinkedHashMap<>();
        for (AttachmentEntity attachment : attachments) {
            Long eventId = attachment.groupEventId;
            if (eventId == null) continue;
            AttachmentView view = view(attachment, urls.get(attachment.objectKey));
            if (attachment.occurrenceDate == null) {
                series.computeIfAbsent(eventId, key -> new ArrayList<>()).add(view);
            } else {
                occurrences.computeIfAbsent(eventId, key -> new LinkedHashMap<>())
                        .computeIfAbsent(attachment.occurrenceDate, key -> new ArrayList<>()).add(view);
            }
        }
        Map<Long, GroupEventAttachmentSet> result = new LinkedHashMap<>();
        for (Long eventId : series.keySet()) {
            result.put(eventId, new GroupEventAttachmentSet(List.copyOf(series.get(eventId)), Map.of()));
        }
        for (Map.Entry<Long, Map<LocalDate, List<AttachmentView>>> entry : occurrences.entrySet()) {
            Map<LocalDate, List<AttachmentView>> byDate = new LinkedHashMap<>();
            entry.getValue().forEach((date, items) -> byDate.put(date, List.copyOf(items)));
            result.put(entry.getKey(), new GroupEventAttachmentSet(
                    result.containsKey(entry.getKey()) ? result.get(entry.getKey()).series() : List.of(),
                    Map.copyOf(byDate)));
        }
        return Map.copyOf(result);
    }

    public record GroupEventAttachmentSet(List<AttachmentView> series,
                                          Map<LocalDate, List<AttachmentView>> occurrences) {
        public static final GroupEventAttachmentSet EMPTY = new GroupEventAttachmentSet(List.of(), Map.of());

        public GroupEventAttachmentSet {
            series = List.copyOf(series);
            occurrences = Map.copyOf(occurrences);
        }

        public List<AttachmentView> forOccurrence(LocalDate date, boolean overridden) {
            if (!overridden) return series;
            return occurrences.getOrDefault(date, List.of());
        }
    }

    public AttachmentView view(AttachmentEntity attachment, String url) {
        return new AttachmentView(attachment.id, attachment.fileName, attachment.contentType,
                attachment.sizeBytes, AttachmentPolicy.isImage(attachment.contentType), url, attachment.createdAt);
    }

    private String targetDisposition(AttachmentEntity attachment) {
        if (AttachmentPolicy.isImage(attachment.contentType)
                || AttachmentPolicy.browserPreviewable(attachment.contentType)) {
            return "inline";
        }
        return AttachmentPolicy.contentDisposition(attachment.fileName);
    }
}
