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
        assertTrue(RoutePolicy.isPublic("/auth/request-code"));
        assertTrue(RoutePolicy.isPublic("/auth/verify"));
        assertTrue(RoutePolicy.isPublic("/auth/password"));
    }

    @Test void actuatorEndpointsAreNotPublic() {
        assertFalse(RoutePolicy.isPublic("/actuator"));
        assertFalse(RoutePolicy.isPublic("/actuator/health"));
        assertFalse(RoutePolicy.isPublic("/actuator/info"));
        assertFalse(RoutePolicy.isPublic("/actuator/health/readiness"));
    }

    @Test void protectedRoutesAreNotClassifiedAsPublic() {
        assertFalse(RoutePolicy.isPublic("/todos"));
        assertFalse(RoutePolicy.isPublic("/events"));
        assertFalse(RoutePolicy.isPublic("/auth/consent"));
        assertFalse(RoutePolicy.isPublic("/auth/logout"));
        assertFalse(RoutePolicy.isPublic("/auth/me"));
        assertFalse(RoutePolicy.isPublic("/auth/phone-change/request-code"));
        assertFalse(RoutePolicy.isPublic("/auth/email/request-code"));
        assertFalse(RoutePolicy.isPublic("/admin/me"));
        assertFalse(RoutePolicy.isPublic("/platform/accounts"));
        assertTrue(RoutePolicy.isAdminPath("/admin/me"));
        assertTrue(RoutePolicy.isAdminPath("/platform/admins"));
        assertTrue(RoutePolicy.isAdminLogin("/admin/login"));
    }

    @Test void publicMatchersAndIsPublicAgreeOnEveryEntry() {
        for (String pattern : RoutePolicy.publicMatchers()) {
            String sample = pattern.replace("**", "1");
            assertTrue(RoutePolicy.isPublic(sample), "pattern " + pattern + " should be classified public");
        }
        assertEquals(RoutePolicy.publicMatchers().length, 10);
    }
}
