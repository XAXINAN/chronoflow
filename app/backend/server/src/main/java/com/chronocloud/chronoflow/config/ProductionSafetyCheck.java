package com.chronocloud.chronoflow.config;

import com.chronocloud.chronoflow.common.security.ServiceSecrets;
import java.util.Locale;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class ProductionSafetyCheck {
    private static final Set<String> DEFAULT_DATABASE_USERS = Set.of("chronoflow", "postgres");
    private static final Set<String> DEFAULT_DATABASE_PASSWORDS = Set.of("chronoflow_dev", "chronoflow", "postgres", "password");

    public ProductionSafetyCheck(
            Environment environment,
            @Value("${APP_ENV:development}") String appEnv,
            @Value("${SPRING_DATASOURCE_USERNAME:chronoflow}") String username,
            @Value("${SPRING_DATASOURCE_PASSWORD:chronoflow_dev}") String password) {
        if (!ServiceSecrets.isProduction(appEnv, environment)) return;
        String normalizedUser = username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
        String normalizedPassword = password == null ? "" : password.trim();
        String lowerPassword = normalizedPassword.toLowerCase(Locale.ROOT);
        if (normalizedUser.isEmpty() || DEFAULT_DATABASE_USERS.contains(normalizedUser)) {
            throw new IllegalStateException("SPRING_DATASOURCE_USERNAME must not use a default account in production");
        }
        if (normalizedPassword.isEmpty()
                || DEFAULT_DATABASE_PASSWORDS.contains(lowerPassword)
                || lowerPassword.contains("change-me")
                || lowerPassword.contains("replace-with")
                || lowerPassword.contains("generate-a")) {
            throw new IllegalStateException("SPRING_DATASOURCE_PASSWORD must be a unique non-default value in production");
        }
    }
}
