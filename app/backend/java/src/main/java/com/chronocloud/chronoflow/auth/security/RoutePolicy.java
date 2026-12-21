package com.chronocloud.chronoflow.auth.security;

/**
 * One place that decides which HTTP entry points need a user token, an admin
 * token, or no token at all. Filters and the Spring Security chain both use it.
 */
public final class RoutePolicy {
    private RoutePolicy() {}

    public static boolean isAdminLogin(String path) {
        return path.equals("/admin/login");
    }

    public static boolean isAdminPath(String path) {
        return path.startsWith("/admin/") || path.startsWith("/platform/");
    }

    public static boolean isPublic(String path) {
        return path.equals("/health")
                || path.equals("/ready")
                || path.startsWith("/actuator/health/")
                || path.startsWith("/actuator/")
                || path.equals("/error")
                || path.equals("/app/version")
                || path.startsWith("/attachments/preview/")
                || path.equals("/auth/request-code")
                || path.equals("/auth/verify")
                || path.equals("/auth/password")
                || isAdminLogin(path);
    }

    /** Public matchers for the Spring Security chain (kept in sync with isPublic). */
    public static String[] publicMatchers() {
        return new String[] {
                "/health", "/ready", "/actuator/**", "/error", "/app/version",
                "/attachments/preview/**", "/auth/request-code", "/auth/verify",
                "/auth/password", "/admin/login"
        };
    }
}
