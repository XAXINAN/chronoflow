package com.chronocloud.chronoflow.auth.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class PersonalTenantRequests {
    private PersonalTenantRequests() {}
    public record LookupRequest(@NotBlank @Size(max=20) String tenant_code, @NotBlank @Size(max=40) String personnel_number) {}
    public record JoinRequest(@NotBlank @Size(min=8,max=2000) String lookup_token) {}
}
