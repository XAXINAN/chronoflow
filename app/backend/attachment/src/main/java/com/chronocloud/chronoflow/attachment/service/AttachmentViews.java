package com.chronocloud.chronoflow.attachment.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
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
