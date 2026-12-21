package com.chronocloud.chronoflow.attachment.model;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class AttachmentRequests {
    private AttachmentRequests() {}

    public record UploadRequest(
            @NotBlank @Size(max = 255) String file_name,
            @NotBlank @Size(max = 120) String content_type,
            @NotNull @Min(1) Integer size_bytes) {}

    public record CompleteRequest(@NotBlank @Size(min = 36, max = 36) String upload_id) {}
}
