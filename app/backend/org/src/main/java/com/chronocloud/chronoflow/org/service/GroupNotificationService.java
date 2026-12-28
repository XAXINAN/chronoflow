package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.NotificationEntity;
import com.chronocloud.chronoflow.org.model.GroupResponses.NotificationView;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupNotificationService {
    private final GroupMapper mapper;
    private final GroupPayloadCodec codec;
    private final GroupPushService pushService;

    public GroupNotificationService(GroupMapper mapper, GroupPayloadCodec codec, GroupPushService pushService) {
        this.mapper = mapper;
        this.codec = codec;
        this.pushService = pushService;
    }

    @Transactional
    public void notifyUsers(Collection<Long> recipientIds, Long groupId, String kind,
                            String referenceType, String referenceId, String title, String body,
                            String dedupeSeed) {
        LinkedHashSet<Long> recipients = new LinkedHashSet<>();
        for (Long id : recipientIds) if (id != null && id > 0) recipients.add(id);
        if (recipients.isEmpty()) return;
        List<GroupPushService.NotificationPush> pushRequests = new ArrayList<>();
        for (Long userId : recipients) {
            long id = mapper.nextNotificationId();
            NotificationEntity notification = new NotificationEntity();
            notification.id = id;
            notification.userId = userId;
            notification.groupId = groupId;
            notification.kind = kind;
            notification.referenceType = referenceType;
            notification.referenceId = referenceId;
            notification.dedupeKey = dedupeKey(kind, referenceType, referenceId, dedupeSeed);
            notification.protectedPayload = codec.encryptNotification(userId, id,
                    new GroupPayloadCodec.NotificationValues(title, body));
            if (mapper.insertNotification(notification) > 0) {
                pushRequests.add(new GroupPushService.NotificationPush(
                        id, groupId, userId, kind, referenceType, referenceId));
            }
        }
        pushService.scheduleAfterCommit(pushRequests);
    }

    public Pagination.PageResult<NotificationView> list(long userId, boolean unreadOnly, Integer limit, Integer offset) {
        Pagination.Page page = Pagination.page(limit, offset);
        long total = mapper.countNotifications(userId, unreadOnly);
        List<NotificationView> items = mapper.listNotifications(userId, unreadOnly, page.limit(), page.offset())
                .stream().map(notification -> view(userId, notification)).toList();
        return page.result(items, total);
    }

    @Transactional
    public void markRead(long userId, long notificationId) {
        if (mapper.markNotificationRead(notificationId, userId) == 0) {
            throw ApiException.notFound("通知不存在");
        }
    }

    @Transactional
    public void markAllRead(long userId) {
        mapper.markAllNotificationsRead(userId);
    }

    @Transactional
    public void markReferenceRead(long userId, String referenceType, String referenceId) {
        if (referenceType == null || referenceId == null) return;
        mapper.markNotificationsReadByReference(userId, referenceType, referenceId);
    }

    private NotificationView view(long userId, NotificationEntity notification) {
        var values = codec.decryptNotification(userId, notification.id, notification.protectedPayload);
        return new NotificationView(notification.id, notification.groupId, notification.kind,
                notification.referenceType, notification.referenceId, values.title(), values.body(),
                notification.createdAt, notification.readAt);
    }

    private static String dedupeKey(String kind, String referenceType, String referenceId, String seed) {
        String raw = kind + ":" + (referenceType == null ? "-" : referenceType) + ":"
                + (referenceId == null ? "-" : referenceId) + ":" + (seed == null ? "" : seed);
        if (raw.length() <= 160) return raw;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return raw.substring(0, 120) + ":" + HexFormat.of().formatHex(digest).substring(0, 32);
        } catch (Exception exception) {
            return raw.substring(0, 160);
        }
    }
}
