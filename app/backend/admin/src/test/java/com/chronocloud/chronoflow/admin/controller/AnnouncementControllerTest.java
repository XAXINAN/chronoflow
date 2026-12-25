package com.chronocloud.chronoflow.admin.controller;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import com.chronocloud.chronoflow.common.error.ApiException;
import java.util.HashMap;
import java.util.List;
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

    @Test
    void unknownAnnouncementKindIsRejected() {
        var jdbc = mock(JdbcTemplate.class);
        var controller = new AnnouncementController(jdbc);
        var admin = new AdminPrincipal(1, "super_admin", "root");
        var error = assertThrows(ApiException.class, () -> controller.create(admin,
                Map.of("kind", "other", "title", "公告", "body", "正文", "level", "info")));
        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verifyNoInteractions(jdbc);
    }

    @Test
    void softwareUpdateAnnouncementDoesNotAcceptExternalAction() {
        var jdbc = mock(JdbcTemplate.class);
        var controller = new AnnouncementController(jdbc);
        var admin = new AdminPrincipal(1, "super_admin", "root");
        var error = assertThrows(ApiException.class, () -> controller.create(admin,
                Map.of("kind", "software_update", "title", "新版本", "body", "更新说明", "level", "info",
                        "action_label", "下载", "action_url", "https://chronocloud.top/downloads/")));
        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verifyNoInteractions(jdbc);
    }

    @Test
    void softwareUpdateAnnouncementCarriesCurrentUpdateMetadata() {
        var jdbc = mock(JdbcTemplate.class);
        var row = new HashMap<String, Object>();
        row.put("id", 1L);
        row.put("kind", "software_update");
        when(jdbc.queryForList(anyString(), org.mockito.ArgumentMatchers.<Object>any(), org.mockito.ArgumentMatchers.<Object>any())).thenReturn(List.of(row));
        var controller = new AnnouncementController(jdbc);
        var result = controller.active("android", 9);
        @SuppressWarnings("unchecked")
        var update = (Map<String, Object>) result.get(0).get("update");
        assertNotNull(update);
        assertEquals("android", update.get("platform"));
        assertTrue(update.containsKey("version_code"));
        assertTrue(update.containsKey("deltas"));
    }

    @Test
    void softwareUpdateAnnouncementRequiresSupportedClientRange() {
        var jdbc = mock(JdbcTemplate.class);
        var controller = new AnnouncementController(jdbc);
        var admin = new AdminPrincipal(1, "super_admin", "root");
        var error = assertThrows(ApiException.class, () -> controller.create(admin,
                Map.of("kind", "software_update", "title", "新版本", "body", "更新说明", "level", "info",
                        "min_version_code", 9, "max_version_code", 11)));
        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verifyNoInteractions(jdbc);
    }

    @Test
    void disabledVersionGetsNonDismissibleForcedUpdate() {
        var update = Map.<String, Object>of("version", "0.0.12", "version_code", 13);
        var forced = AnnouncementController.forcedAnnouncement(12, update);
        assertEquals(-12, ((Number) forced.get("id")).intValue());
        assertEquals("software_update", forced.get("kind"));
        assertEquals("critical", forced.get("level"));
        assertEquals(false, forced.get("dismissible"));
        assertEquals(true, forced.get("forced"));
        assertEquals(update, forced.get("update"));
    }

    @Test
    void latestVersionCannotBeDisabled() {
        var jdbc = mock(JdbcTemplate.class);
        var controller = new AnnouncementController(jdbc);
        var admin = new AdminPrincipal(1, "super_admin", "root");
        var error = assertThrows(ApiException.class, () -> controller.setVersionDisabled(admin, 13, Map.of("disabled", true)));
        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verifyNoInteractions(jdbc);
    }
}
