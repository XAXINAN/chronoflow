package com.chronocloud.chronoflow.auth.model;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class AvatarRequests {
    private AvatarRequests() {}
    public record UploadRequest(@NotNull String content_type, @NotNull @Min(1) @Max(5242880) Integer size_bytes) {}
    public record CompleteRequest(@NotNull @Size(min=36,max=36) String upload_id) {}
}
