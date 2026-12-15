package com.chronocloud.chronoflow.tenant.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public final class MembershipRequests {
    private MembershipRequests() {}
    public record MembershipRequest(@Positive long person_id, @Positive long organization_id, @NotBlank @Pattern(regexp="member|manager") String role) {}
    public record MembershipPatchRequest(@NotBlank @Pattern(regexp="member|manager") String role) {}
    public record ReviewRequest(@Size(max=200) String note) {}
}
