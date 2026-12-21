package com.chronocloud.chronoflow.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SecurityConfigTest {
    private static final String SECRET = "test-only-jwt-secret-long-enough-for-hmac";
    private final SecurityConfig config = new SecurityConfig();

    @Test
    void productionProfileCannotEnableDevelopmentCodes() {
        var environment = new MockEnvironment();
        environment.setActiveProfiles("metrics", "production");
        assertThrows(IllegalStateException.class, () -> config.jwtSecretKey(SECRET, environment, "development"));
        assertNotNull(config.jwtSecretKey(SECRET, environment, "production"));
        assertThrows(IllegalStateException.class,
                () -> config.jwtSecretKey("local-development-secret-change-me", environment, "production"));
    }

    @Test
    void appEnvironmentProtectsProductionWithoutAProfile() {
        var environment = new MockEnvironment();
        assertThrows(IllegalStateException.class, () -> config.jwtSecretKey(SECRET, environment, "prodution"));
        assertThrows(IllegalStateException.class, () -> config.jwtSecretKey("密".repeat(10), environment, "production"));
        assertNotNull(config.jwtSecretKey("密".repeat(11), environment, "production"));
        assertThrows(IllegalStateException.class,
                () -> config.jwtSecretKey("local-development-secret-change-me", environment, "production"));
        assertNotNull(config.jwtSecretKey(SECRET, environment, "development"));
    }
}
