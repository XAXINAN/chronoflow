package com.chronocloud.chronoflow.platform.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class PlatformRequests {
    private PlatformRequests() {}
    public record TenantRequest(@NotBlank @Size(min=2,max=80) String name) {}
    public record TenantStatusRequest(boolean disabled,@Size(max=500) String reason) {}
    public record FirstAdminRequest(String existing_username,@Size(min=3,max=80) String new_username,@Size(min=12,max=256) String initial_password) {}
    public record ManagerRequest(@NotBlank @Size(min=3,max=80) String username,@Size(min=12,max=256) String password) {}
    public record PlatformAdminStatusRequest(boolean disabled,@Size(max=500) String reason) {}
}
