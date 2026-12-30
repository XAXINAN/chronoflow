package com.chronocloud.chronoflow.org.model;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

public final class GroupResponses {
    private GroupResponses() {}

    public record GroupView(
            long id,
            long owner_id,
            String name,
            String description,
            String join_mode,
            String avatar_url,
            String role,
            int member_count,
            int admin_count,
            String latest_announcement,
            String invite_code,
            String qr_payload,
            boolean push_enabled,
            OffsetDateTime created_at) {}

    public record MemberView(
            long user_id,
            String chronoflow_number,
            String nickname,
            String avatar_url,
            String role,
            String status,
            OffsetDateTime joined_at,
            boolean ever_removed) {}

    public record InvitationView(
            long id,
            long group_id,
            String group_name,
            String group_avatar_url,
            long inviter_id,
            String inviter_nickname,
            String status,
            OffsetDateTime created_at) {}

    public record JoinRequestView(
            long id,
            long group_id,
            String group_name,
            long user_id,
            String nickname,
            String chronoflow_number,
            String avatar_url,
            String source,
            String status,
            OffsetDateTime created_at) {}

    public record InviteCodeView(String invite_code, int version, String qr_payload) {}

    public record JoinResultView(String status, long group_id, String group_name, Long request_id) {}

    public record AnnouncementView(
            long id,
            long group_id,
            Long author_id,
            String author_nickname,
            String content,
            OffsetDateTime created_at,
            OffsetDateTime updated_at) {}

    public record GroupEventView(
            long id,
            long group_id,
            String group_name,
            boolean can_manage,
            boolean in_audience,
            Long publisher_id,
            String title,
            OffsetDateTime start_at,
            OffsetDateTime end_at,
            String notes,
            String place_name,
            String address,
            Double latitude,
            Double longitude,
            JsonNode recurrence,
            LocalDate occurrence_date,
            boolean recurring,
            Integer default_reminder_minutes,
            Integer my_reminder_minutes,
            boolean my_reminder_enabled,
            String audience_mode,
            List<Long> member_ids,
            List<AttachmentView> attachments,
            boolean my_read) {}

    public record EventReadMemberView(
            long user_id,
            String chronoflow_number,
            String nickname,
            String avatar_url,
            String member_status,
            boolean read,
            OffsetDateTime read_at,
            OffsetDateTime read_reminded_at,
            List<OffsetDateTime> read_history) {}

    public record EventReadStatusView(
            long group_event_id,
            LocalDate occurrence_date,
            int read_count,
            int unread_count,
            List<EventReadMemberView> members) {}

    public record TodoMemberStateView(
            long user_id,
            String chronoflow_number,
            String nickname,
            String avatar_url,
            String member_status,
            boolean read,
            OffsetDateTime read_at,
            OffsetDateTime read_reminded_at,
            boolean completed,
            OffsetDateTime completed_at,
            OffsetDateTime completed_reminded_at,
            String feedback,
            OffsetDateTime feedback_at,
            String return_reason,
            OffsetDateTime returned_at,
            boolean can_complete) {}

    public record GroupTodoView(
            long id,
            long group_id,
            String group_name,
            boolean can_manage,
            Long publisher_id,
            String title,
            OffsetDateTime due_at,
            String place_name,
            Double latitude,
            Double longitude,
            String audience_mode,
            List<Long> member_ids,
            List<AttachmentView> attachments,
            boolean in_audience,
            boolean can_complete,
            boolean my_read,
            boolean completed,
            OffsetDateTime completed_at,
            String feedback,
            OffsetDateTime feedback_at,
            String return_reason,
            OffsetDateTime returned_at,
            Integer read_count,
            Integer completed_count,
            Integer recipient_count) {}

    public record TodoProgressView(
            long group_todo_id,
            int recipient_count,
            int read_count,
            int completed_count,
            List<TodoMemberStateView> members) {}

    public record NotificationView(
            long id,
            Long group_id,
            String kind,
            String reference_type,
            String reference_id,
            String title,
            String body,
            OffsetDateTime created_at,
            OffsetDateTime read_at) {}
}
