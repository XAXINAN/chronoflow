package com.chronocloud.chronoflow.org.model;

import java.time.LocalDate;
import java.time.OffsetDateTime;

public final class GroupEntities {
    private GroupEntities() {}

    public static class GroupEntity {
        public Long id;
        public Long ownerId;
        public String name;
        public String joinMode;
        public String inviteCode;
        public Integer inviteCodeVersion;
        public String avatarKey;
        public String protectedPayload;
        public OffsetDateTime createdAt;
        public OffsetDateTime updatedAt;
    }

    public static class GroupMemberEntity {
        public Long groupId;
        public Long userId;
        public String role;
        public String status;
        public OffsetDateTime joinedAt;
        public OffsetDateTime leftAt;
        public OffsetDateTime removedAt;
        public Boolean everRemoved;
        public OffsetDateTime updatedAt;
    }

    public static class JoinRequestEntity {
        public Long id;
        public Long groupId;
        public Long userId;
        public String source;
        public String status;
        public Long reviewedBy;
        public OffsetDateTime createdAt;
        public OffsetDateTime reviewedAt;
    }

    public static class InvitationEntity {
        public Long id;
        public Long groupId;
        public Long inviterId;
        public Long inviteeId;
        public String status;
        public OffsetDateTime createdAt;
        public OffsetDateTime respondedAt;
    }

    public static class AnnouncementEntity {
        public Long id;
        public Long groupId;
        public Long authorId;
        public String protectedPayload;
        public OffsetDateTime createdAt;
        public OffsetDateTime updatedAt;
        public OffsetDateTime deletedAt;
    }

    public static class GroupEventEntity {
        public Long id;
        public Long groupId;
        public Long publisherId;
        public String title;
        public OffsetDateTime startAt;
        public OffsetDateTime endAt;
        public String recurrence;
        public Integer defaultReminderMinutes;
        public String audienceMode;
        public String protectedPayload;
        public OffsetDateTime createdAt;
        public OffsetDateTime updatedAt;
    }

    public static class GroupEventExceptionEntity {
        public Long groupEventId;
        public LocalDate occurrenceDate;
        public Boolean cancelled;
        public OffsetDateTime startAt;
        public OffsetDateTime endAt;
        public String protectedPayload;
        public Boolean attachmentsOverridden = false;
        public OffsetDateTime updatedAt;
    }

    public static class GroupEventReadEntity {
        public Long id;
        public Long groupEventId;
        public LocalDate occurrenceDate;
        public Long userId;
        public OffsetDateTime readAt;
        public OffsetDateTime invalidatedAt;
        public OffsetDateTime createdAt;
    }

    public static class GroupEventReminderEntity {
        public Long groupEventId;
        public LocalDate occurrenceDate;
        public Long userId;
        public Integer reminderMinutes;
        public Boolean enabled;
        public OffsetDateTime updatedAt;
    }

    public static class GroupTodoEntity {
        public Long id;
        public Long groupId;
        public Long publisherId;
        public String title;
        public OffsetDateTime dueAt;
        public String audienceMode;
        public String protectedPayload;
        public OffsetDateTime createdAt;
        public OffsetDateTime updatedAt;
    }

    public static class GroupTodoStateEntity {
        public Long groupTodoId;
        public Long userId;
        public OffsetDateTime readAt;
        public OffsetDateTime readRemindedAt;
        public Boolean completed;
        public OffsetDateTime completedAt;
        public OffsetDateTime completedRemindedAt;
        public String feedbackPayload;
        public OffsetDateTime feedbackAt;
        public String returnReasonPayload;
        public OffsetDateTime returnedAt;
        public OffsetDateTime updatedAt;
    }

    public static class NotificationEntity {
        public Long id;
        public Long userId;
        public Long groupId;
        public String kind;
        public String referenceType;
        public String referenceId;
        public String dedupeKey;
        public String protectedPayload;
        public OffsetDateTime createdAt;
        public OffsetDateTime readAt;
    }

    public static class PushPreferenceEntity {
        public Long groupId;
        public Long userId;
        public Boolean pushEnabled;
        public OffsetDateTime updatedAt;
    }

    public static class PushDeviceEntity {
        public Long id;
        public Long userId;
        public String platform;
        public String deviceToken;
        public String tokenHash;
        public OffsetDateTime createdAt;
        public OffsetDateTime updatedAt;
    }

    public static class UserPublicEntity {
        public Long id;
        public String chronoflowNumber;
        public String nickname;
        public String avatarKey;
    }
}
