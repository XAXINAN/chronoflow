package com.chronocloud.chronoflow.org.model;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

public final class GroupRequests {
    private GroupRequests() {}

    public record CreateGroupRequest(
            @NotBlank @Size(max = 100) String name,
            @Size(max = 1000) String description,
            @Size(max = 16) String join_mode,
            @Size(max = 2000) String announcement,
            Integer avatar_attachment_id) {}

    public record UpdateGroupRequest(
            @NotBlank @Size(max = 100) String name,
            @Size(max = 1000) String description,
            @Size(max = 16) String join_mode,
            Integer avatar_attachment_id) {}

    public record GroupAvatarRequest(@NotNull Integer attachment_id) {}

    public record JoinGroupRequest(
            @NotBlank @Size(max = 32) String invite_code,
            @Size(max = 16) String source) {}

    public record InviteUserRequest(@NotBlank @Size(max = 20) String chronoflow_number) {}

    public record MemberRoleRequest(@NotBlank String role) {}

    public record TransferOwnerRequest(@NotNull Long user_id) {}

    public record AnnouncementRequest(@NotBlank @Size(max = 2000) String content) {}

    public record GroupEventRequest(
            @NotBlank @Size(max = 200) String title,
            OffsetDateTime start_at,
            OffsetDateTime end_at,
            @Size(max = 4000) String notes,
            @Size(max = 200) String place_name,
            @Size(max = 500) String address,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            JsonNode recurrence,
            @DecimalMin("0") @DecimalMax("525600") Integer reminder_minutes,
            @Size(max = 16) String audience_mode,
            List<Long> member_ids,
            @Size(max = 5, message = "每条日程最多 5 个附件") List<Integer> attachment_ids) {}

    public record EventReminderRequest(
            @NotNull LocalDate occurrence_date,
            @DecimalMin("0") @DecimalMax("525600") Integer reminder_minutes,
            Boolean enabled) {}

    public record GroupTodoRequest(
            @NotBlank @Size(max = 300) String title,
            OffsetDateTime due_at,
            @Size(max = 200) String place_name,
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            @Size(max = 16) String audience_mode,
            List<Long> member_ids,
            @Size(max = 5, message = "每条待办最多 5 个附件") List<Integer> attachment_ids,
            Boolean reset_completion) {}

    public record TodoStateRequest(@NotNull Boolean completed) {}

    public record TodoNudgeRequest(@NotBlank String type) {}

    public record FeedbackRequest(@Size(max = 2000) String feedback) {}

    public record ReturnRequest(@NotBlank @Size(max = 2000) String reason) {}

    public record PushPreferenceRequest(@NotNull Boolean enabled) {}

    public record PushDeviceRequest(
            @NotBlank @Size(max = 256) String device_token,
            @NotBlank @Size(max = 16) String platform) {}
}
