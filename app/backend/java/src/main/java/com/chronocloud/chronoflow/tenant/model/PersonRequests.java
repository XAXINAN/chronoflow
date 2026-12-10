package com.chronocloud.chronoflow.tenant.model;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class PersonRequests {
    private PersonRequests() {}
    public record PersonRequest(@NotBlank @Size(max=80) String name, @NotBlank @Size(max=40) String personnel_number, @Size(max=50) List<Long> organization_ids) {}
    public record PersonPatchRequest(@Size(min=1,max=80) String name, @Size(min=1,max=40) String personnel_number, Boolean disabled) {}
    public record ImportRequest(@NotBlank @Size(max=524288) String csv_text, Boolean dry_run) {}
}
