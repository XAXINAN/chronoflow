package com.chronocloud.chronoflow.admin.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class AdminRequests {
    private AdminRequests() {}
    public record LoginRequest(@NotBlank @Size(max=80) String username, @NotBlank @Size(max=256) String password) {}
    public record AdminStatusRequest(@NotNull Boolean disabled, @NotBlank @Size(min=2,max=500) String reason) {}
    public record UserStatusRequest(@NotNull Boolean disabled, @NotBlank @Size(min=2,max=500) String reason) {}
}
