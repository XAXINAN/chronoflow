package com.chronocloud.chronoflow.department.model;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * 部门管理接口的稳定响应类型。
 *
 * <p>此前控制器直接返回 MyBatis 记录类型，持久层字段或命名调整会无意改变对外 JSON，
 * 并把授权与业务规则留在控制器。这里固定 JSON 字段名（与原有契约一致），服务层负责
 * 从持久层记录转换，控制器只做 HTTP 协议转换。
 */
public final class DepartmentResponses {
    private DepartmentResponses() {}

    public record Audit(long id, Long actorUserId, Long actorAdminId, long departmentId, String departmentName,
            String action, Long targetId, String result, String detail, OffsetDateTime createdAt) {}

    public record Content(long id, long tenantId, String kind, String title, String notes, OffsetDateTime scheduledAt,
            OffsetDateTime createdAt, OffsetDateTime updatedAt) {}

    public record Managed(Content content, List<Long> departmentIds) {}

    public record VisibleContent(long id, long tenantId, String organizationName, String kind, String title, String notes,
            OffsetDateTime scheduledAt, OffsetDateTime createdAt, OffsetDateTime updatedAt, boolean completed) {}

    public record Feedback(long id, long tenantId, long departmentId, String departmentName, String personnelNumber,
            String message, String status, String resolution, OffsetDateTime createdAt, OffsetDateTime resolvedAt) {}
}
