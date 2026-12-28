package com.chronocloud.chronoflow.common.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import org.springframework.core.env.Environment;

public final class ServiceSecrets {
    private static final Set<String> VALID_ENVIRONMENTS = Set.of("development", "test", "production");

    private ServiceSecrets() {}

    public static String resolve(String name, String configured, String jwtSecret,
                                 String appEnv, Environment environment) {
        String candidate = configured == null ? "" : configured.trim();
        String jwt = jwtSecret == null ? "" : jwtSecret.trim();
        boolean production = isProduction(appEnv, environment);
        if (!candidate.isEmpty()) {
            if (production && (candidate.getBytes(StandardCharsets.UTF_8).length < 32 || looksPlaceholder(candidate))) {
                throw new IllegalStateException(name + " must be a unique secret of at least 32 bytes in production");
            }
            if (!jwt.isEmpty() && MessageDigest.isEqual(candidate.getBytes(StandardCharsets.UTF_8),
                    jwt.getBytes(StandardCharsets.UTF_8))) {
                throw new IllegalStateException(name + " must not reuse JWT_SECRET");
            }
            return candidate;
        }
        if (production) {
            throw new IllegalStateException(name + " must be configured independently in production");
        }
        if (jwt.isEmpty()) {
            throw new IllegalStateException(name + " or JWT_SECRET must be configured");
        }
        return jwt;
    }

    public static boolean isProduction(String appEnv, Environment environment) {
        String normalized = appEnv == null || appEnv.isBlank()
                ? "development" : appEnv.trim().toLowerCase(Locale.ROOT);
        if (!VALID_ENVIRONMENTS.contains(normalized)) {
            throw new IllegalStateException("APP_ENV must be development, test, or production");
        }
        boolean productionProfile = environment != null
                && Arrays.stream(environment.getActiveProfiles()).anyMatch("production"::equalsIgnoreCase);
        if (productionProfile && !"production".equals(normalized)) {
            throw new IllegalStateException("APP_ENV must be production when the production profile is active");
        }
        return productionProfile || "production".equals(normalized);
    }

    private static boolean looksPlaceholder(String value) {
        String normalized = value.toLowerCase(Locale.ROOT);
        return normalized.contains("change-me")
                || normalized.contains("replace-with")
                || normalized.contains("generate-a")
                || normalized.contains("local-development");
    }
}
