package com.chronocloud.chronoflow.common.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class ServiceSecretsTest {
    private static final String JWT = "jwt-secret-that-is-long-enough-for-hmac-sha256";
    private static final String SERVICE = "independent-service-secret-at-least-32-bytes";

    @Test
    void productionRequiresIndependentSecret() {
        MockEnvironment environment = new MockEnvironment();
        assertThrows(IllegalStateException.class,
                () -> ServiceSecrets.resolve("VERIFICATION_CHALLENGE_SECRET", "", JWT, "production", environment));
        assertThrows(IllegalStateException.class,
                () -> ServiceSecrets.resolve("VERIFICATION_CHALLENGE_SECRET", JWT, JWT, "production", environment));
        assertThrows(IllegalStateException.class,
                () -> ServiceSecrets.resolve("VERIFICATION_CHALLENGE_SECRET", "too-short", JWT, "production", environment));
        assertEquals(SERVICE, ServiceSecrets.resolve(
                "VERIFICATION_CHALLENGE_SECRET", SERVICE, JWT, "production", environment));
    }

    @Test
    void developmentKeepsLegacyFallback() {
        MockEnvironment environment = new MockEnvironment();
        assertEquals(JWT, ServiceSecrets.resolve(
                "VERIFICATION_CHALLENGE_SECRET", "", JWT, "development", environment));
        assertEquals(SERVICE, ServiceSecrets.resolve(
                "VERIFICATION_CHALLENGE_SECRET", SERVICE, JWT, "development", environment));
    }

    @Test
    void productionProfileRequiresProductionAppEnv() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("production");
        assertThrows(IllegalStateException.class,
                () -> ServiceSecrets.resolve("VERIFICATION_CHALLENGE_SECRET", SERVICE, JWT, "test", environment));
    }
}
