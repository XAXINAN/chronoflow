package com.chronocloud.chronoflow.department;

import static org.junit.jupiter.api.Assertions.*;

import com.chronocloud.chronoflow.department.model.DepartmentResponses;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * 部门接口的响应字段名是外部契约（Admin 前端读取 camelCase 字段）。这些类型从 MyBatis
 * 记录类型拆出后，必须继续输出完全相同的 JSON 字段名。
 */
class DepartmentResponseContractTest {
    private final ObjectMapper json = new ObjectMapper().registerModule(new JavaTimeModule());

    @Test
    void auditKeepsExistingFieldNames() {
        JsonNode node = json.valueToTree(new DepartmentResponses.Audit(1L, 2L, null, 3L, "部门", "member.create", 4L,
                "success", "{}", OffsetDateTime.now(ZoneOffset.UTC)));
        assertTrue(node.has("id"));
        assertTrue(node.has("actorUserId"));
        assertTrue(node.has("actorAdminId"));
        assertTrue(node.has("departmentId"));
        assertTrue(node.has("departmentName"));
        assertTrue(node.has("action"));
        assertTrue(node.has("targetId"));
        assertTrue(node.has("result"));
        assertTrue(node.has("detail"));
        assertTrue(node.has("createdAt"));
        assertEquals(10, node.size());
    }

    @Test
    void organizationContentKeepsNestedAndVisibleFieldNames() {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        var content = new DepartmentResponses.Content(1L, 2L, "todo", "标题", null, null, now, now);
        JsonNode managed = json.valueToTree(new DepartmentResponses.Managed(content, List.of(3L, 4L)));
        assertTrue(managed.has("content"));
        assertTrue(managed.path("content").has("scheduledAt"));
        assertTrue(managed.path("content").has("updatedAt"));
        assertEquals(2, managed.path("departmentIds").size());

        JsonNode visible = json.valueToTree(new DepartmentResponses.VisibleContent(1L, 2L, "组织", "event", "标题", "备注", now, now, now, true));
        assertTrue(visible.has("organizationName"));
        assertTrue(visible.has("completed"));
        assertTrue(visible.has("tenantId"));
        assertFalse(visible.has("organization_name"));
    }

    @Test
    void feedbackKeepsExistingFieldNames() {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        JsonNode node = json.valueToTree(new DepartmentResponses.Feedback(1L, 2L, 3L, "部门", "E1", "内容", "open",
                null, now, null));
        assertTrue(node.has("personnelNumber"));
        assertTrue(node.has("departmentName"));
        assertTrue(node.has("resolvedAt"));
        assertEquals(10, node.size());
    }
}
