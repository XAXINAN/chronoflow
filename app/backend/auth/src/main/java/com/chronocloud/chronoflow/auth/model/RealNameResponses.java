package com.chronocloud.chronoflow.auth.model;

public final class RealNameResponses {
    private RealNameResponses() {}
    public record StartResponse(String certify_id, String certify_url, String return_url, String status) {}
    public record ResultResponse(String status, boolean verified, String message) {}
}
