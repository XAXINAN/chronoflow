package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.common.security.SensitiveDataCipher;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Objects;
import org.springframework.stereotype.Component;

/** Authenticated encryption for group-owned business fields. */
@Component
public class GroupPayloadCodec {
    private final SensitiveDataCipher cipher;
    private final ObjectMapper json;

    public GroupPayloadCodec(SensitiveDataCipher cipher, ObjectMapper json) {
        this.cipher = Objects.requireNonNull(cipher);
        this.json = Objects.requireNonNull(json);
    }

    public record GroupValues(String name, String description) {}
    public record GroupEventValues(String title, String notes, String placeName, String address,
                                   Double latitude, Double longitude) {}
    public record GroupTodoValues(String title, String placeName, Double latitude, Double longitude) {}
    public record AnnouncementValues(String content) {}
    public record NotificationValues(String title, String body) {}
    public record TodoMemberValues(String feedback, String returnReason) {}

    public String encryptGroup(long groupId, GroupValues values) {
        return encrypt("groups", groupId, Long.toString(groupId), values);
    }

    public GroupValues decryptGroup(long groupId, String payload) {
        return decrypt("groups", groupId, Long.toString(groupId), payload, GroupValues.class);
    }

    public String encryptEvent(long groupId, long eventId, GroupEventValues values) {
        return encrypt("group_events", groupId, Long.toString(eventId), values);
    }

    public GroupEventValues decryptEvent(long groupId, long eventId, String payload) {
        return decrypt("group_events", groupId, Long.toString(eventId), payload, GroupEventValues.class);
    }

    public String encryptTodo(long groupId, long todoId, GroupTodoValues values) {
        return encrypt("group_todos", groupId, Long.toString(todoId), values);
    }

    public GroupTodoValues decryptTodo(long groupId, long todoId, String payload) {
        return decrypt("group_todos", groupId, Long.toString(todoId), payload, GroupTodoValues.class);
    }

    public String encryptAnnouncement(long groupId, long announcementId, AnnouncementValues values) {
        return encrypt("group_announcements", groupId, Long.toString(announcementId), values);
    }

    public AnnouncementValues decryptAnnouncement(long groupId, long announcementId, String payload) {
        return decrypt("group_announcements", groupId, Long.toString(announcementId), payload, AnnouncementValues.class);
    }

    public String encryptNotification(long userId, long notificationId, NotificationValues values) {
        return encrypt("group_notifications", userId, Long.toString(notificationId), values);
    }

    public NotificationValues decryptNotification(long userId, long notificationId, String payload) {
        return decrypt("group_notifications", userId, Long.toString(notificationId), payload, NotificationValues.class);
    }

    public String encryptTodoMember(long groupId, long todoId, long userId, TodoMemberValues values) {
        return encrypt("group_todo_member_states", groupId, todoId + ":" + userId, values);
    }

    public TodoMemberValues decryptTodoMember(long groupId, long todoId, long userId, String payload) {
        if (payload == null) return new TodoMemberValues(null, null);
        return decrypt("group_todo_member_states", groupId, todoId + ":" + userId, payload, TodoMemberValues.class);
    }

    private String encrypt(String table, long ownerId, String recordId, Object value) {
        try {
            return cipher.encrypt(json.writeValueAsString(value), context(table, ownerId, recordId));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Cannot encode sensitive group record", exception);
        }
    }

    private <T> T decrypt(String table, long ownerId, String recordId, String payload, Class<T> type) {
        if (payload == null) throw new IllegalStateException("Encrypted group record is missing");
        try {
            T value = json.readValue(cipher.decrypt(payload, context(table, ownerId, recordId)), type);
            if (value == null) throw new IllegalStateException("Invalid sensitive group record");
            return value;
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Cannot decode sensitive group record", exception);
        }
    }

    private static SensitiveDataCipher.Context context(String table, long ownerId, String recordId) {
        return new SensitiveDataCipher.Context(table, "payload", ownerId, recordId);
    }
}
