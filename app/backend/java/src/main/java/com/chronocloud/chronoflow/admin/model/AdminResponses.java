package com.chronocloud.chronoflow.admin.model;

public final class AdminResponses {
    private AdminResponses() {}

    public record LoginResponse(String access_token, String role, String workspace) {}
    public record MeResponse(long id, String username, String role, String workspace) {}
}
