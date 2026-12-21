package com.chronocloud.chronoflow.auth.security;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class RoutePolicyTest {
    @Test void publicRoutesNeedNoToken() {
        assertTrue(RoutePolicy.isPublic("/health"));
        assertTrue(RoutePolicy.isPublic("/ready"));
        assertTrue(RoutePolicy.isPublic("/app/version"));
        assertTrue(RoutePolicy.isPublic("/admin/login"));
        assertTrue(RoutePolicy.isPublic("/attachments/preview/1"));
        assertTrue(RoutePolicy.isPublic("/auth/password"));
    }

    @Test void protectedRoutesAreNotClassifiedAsPublic() {
        assertFalse(RoutePolicy.isPublic("/todos"));
        assertFalse(RoutePolicy.isPublic("/admin/me"));
        assertFalse(RoutePolicy.isPublic("/platform/accounts"));
        assertTrue(RoutePolicy.isAdminPath("/admin/me"));
        assertTrue(RoutePolicy.isAdminPath("/platform/admins"));
        assertTrue(RoutePolicy.isAdminLogin("/admin/login"));
    }
}
