package com.chronocloud.chronoflow.web.model;

public final class SystemResponses {
    private SystemResponses() {}
    public record HealthResponse(String status) {}
    public record PostgresqlStatus(boolean ok) {}
    public record ReadinessResponse(String status, PostgresqlStatus postgresql) {}
}
