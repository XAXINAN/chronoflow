package com.chronocloud.chronoflow.tenant.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class OrganizationRequests {
    private OrganizationRequests() {}
    public record CreateRequest(@NotBlank @Size(max=80) String name, Long parent_id) {}
    public record PatchRequest(@Size(min=1,max=80) String name, Long parent_id, boolean move) {}
    public record StatusRequest(boolean disabled, @Size(max=500) String reason) {}
}
