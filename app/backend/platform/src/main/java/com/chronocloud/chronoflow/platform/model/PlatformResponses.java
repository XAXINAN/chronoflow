package com.chronocloud.chronoflow.platform.model;

import java.time.OffsetDateTime;
import java.util.List;

public final class PlatformResponses {
    private PlatformResponses() {}

    public record PageResponse<T>(long total, List<T> items) {}
    public record AdminResponse(long id, String username, String role, boolean disabled) {}
    public record AccountResponse(long id, String phone_masked, String chronoflow_number, String nickname,
                                  boolean disabled, OffsetDateTime created_at) {}
    public record LegacyUserResponse(long id, String phone, boolean disabled, OffsetDateTime created_at) {}
    public record StatusHistoryResponse(long id, String actor_kind, String action, String target_type,
                                        String target_id, String result, String reason, Object detail,
                                        OffsetDateTime created_at) {}
    public record AccountDetailResponse(long id, String phone_masked, String chronoflow_number, String nickname,
                                        boolean disabled, OffsetDateTime created_at, boolean real_name_verified,
                                        List<StatusHistoryResponse> status_history) {}
    public record AccountStatusResponse(long id, boolean disabled) {}
    public record AuditResponse(long id, OffsetDateTime created_at, Long actor_admin_id, String actor_kind,
                                String action, String target_type, String target_id, String result,
                                String reason, Object detail) {}
    public record AuditPageResponse(long total, List<AuditResponse> items) {}
}
