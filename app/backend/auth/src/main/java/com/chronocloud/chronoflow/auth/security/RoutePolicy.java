package com.chronocloud.chronoflow.auth.security;

import java.util.List;
import org.springframework.util.AntPathMatcher;

/**
 * One place that decides which HTTP entry points need a user token, an admin
 * token, or no token at all. Filters and the Spring Security chain both use it.
 */
public final class RoutePolicy {
    private static final AntPathMatcher MATCHER = new AntPathMatcher();
    // /app/version no longer has a controller; keep the legacy path public so old APKs
    // receive 404 and fail their background check silently instead of getting 401.
    private static final List<String> PUBLIC_PATHS = List.of(
            "/health", "/ready", "/app/version", "/app/announcements", "/error",
            "/attachments/preview/**", "/auth/request-code", "/auth/verify",
            "/auth/password", "/admin/login");

    private RoutePolicy() {}

    public static boolean isAdminLogin(String path) {
        return path.equals("/admin/login");
    }

    public static boolean isAdminPath(String path) {
        return path.startsWith("/admin/") || path.startsWith("/platform/");
    }

    public static boolean isPublic(String path) {
        return PUBLIC_PATHS.stream().anyMatch(pattern -> MATCHER.match(pattern, path));
    }

    /** Public matchers for the Spring Security chain, derived from the same path table as isPublic. */
    public static String[] publicMatchers() {
        return PUBLIC_PATHS.toArray(String[]::new);
    }
}
