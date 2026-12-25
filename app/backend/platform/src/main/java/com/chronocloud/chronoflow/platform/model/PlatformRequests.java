package com.chronocloud.chronoflow.platform.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class PlatformRequests {
    private PlatformRequests() {}
    public record ManagerRequest(@NotBlank @Size(min=3,max=80) String username,@Size(min=12,max=256) String password) {}
    public record PlatformAdminStatusRequest(@NotNull Boolean disabled,@NotBlank @Size(min=2,max=500) String reason) {}
}
