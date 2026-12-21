package com.chronocloud.chronoflow.auth.model;

import com.fasterxml.jackson.annotation.JsonInclude;

public final class AuthResponses {
    private AuthResponses() {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record MessageResponse(String message, String development_code) {}
    public record UserSummary(long id, String phone) {}
    public record TokenResponse(String access_token, String token_type, UserSummary user) {}
    public record PhoneChangeResponse(String phone, boolean changed) {}
    public record EmailVerifiedResponse(String email, boolean verified) {}
    public record ConsentResponse(boolean ok, boolean updated) {}
}
