package com.chronocloud.chronoflow.admin.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.common.error.ApiException;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class AnnouncementControllerTest {
    @Test
    void platformAdminCanListAndValidateAnnouncementActions() {
        var jdbc = mock(JdbcTemplate.class);
        var controller = new AnnouncementController(jdbc);
        var platformAdmin = new AdminPrincipal(2, "platform_admin", "ops");
        assertDoesNotThrow(() -> controller.list(platformAdmin));
        clearInvocations(jdbc);
        var error = assertThrows(ApiException.class, () -> controller.create(platformAdmin,
                Map.of("title", "公告", "body", "正文", "level", "info",
                        "action_url", "https://example.invalid/download")));
        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verifyNoInteractions(jdbc);
    }

    @Test
    void unknownRoleCannotManageAnnouncements() {
        var controller = new AnnouncementController(mock(JdbcTemplate.class));
        var error = assertThrows(ApiException.class, () -> controller.list(new AdminPrincipal(3, "viewer", "guest")));
        assertEquals(ApiException.Kind.FORBIDDEN, error.kind());
    }

    @Test
    void announcementLinksMustStayOnOfficialHost() {
        var jdbc = mock(JdbcTemplate.class);
        var controller = new AnnouncementController(jdbc);
        var admin = new AdminPrincipal(1, "super_admin", "root");
        var error = assertThrows(ApiException.class, () -> controller.create(admin,
                Map.of("title", "公告", "body", "正文", "level", "info",
                        "action_url", "https://example.invalid/download")));
        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verifyNoInteractions(jdbc);
    }
}
