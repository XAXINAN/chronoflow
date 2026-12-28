package com.chronocloud.chronoflow.config;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class ProductionSafetyCheckTest {
    private final MockEnvironment environment = new MockEnvironment();

    @Test
    void productionRejectsDefaultDatabaseCredentials() {
        assertThrows(IllegalStateException.class,
                () -> new ProductionSafetyCheck(environment, "production", "chronoflow", "strong-database-password"));
        assertThrows(IllegalStateException.class,
                () -> new ProductionSafetyCheck(environment, "production", "chronoflow_app", "chronoflow_dev"));
        assertThrows(IllegalStateException.class,
                () -> new ProductionSafetyCheck(environment, "production", "postgres", "strong-database-password"));
    }

    @Test
    void productionAcceptsExplicitNonDefaultDatabaseCredentials() {
        assertDoesNotThrow(() -> new ProductionSafetyCheck(
                environment, "production", "chronoflow_app", "unique-database-password"));
    }

    @Test
    void testEnvironmentKeepsDevelopmentDefaults() {
        assertDoesNotThrow(() -> new ProductionSafetyCheck(
                environment, "test", "chronoflow", "chronoflow_dev"));
    }
}
