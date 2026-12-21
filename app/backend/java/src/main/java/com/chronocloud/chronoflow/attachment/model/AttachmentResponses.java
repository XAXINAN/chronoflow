package com.chronocloud.chronoflow.attachment.model;

import com.fasterxml.jackson.annotation.JsonInclude;

public final class AttachmentResponses {
    private AttachmentResponses() {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ReadUrlResponse(String url, String expires_at, String preview_path) {}
}
