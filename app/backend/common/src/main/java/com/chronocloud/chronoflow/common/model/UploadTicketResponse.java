package com.chronocloud.chronoflow.common.model;

import java.util.Map;

public record UploadTicketResponse(String upload_id, String upload_url, String method,
                                   Map<String, String> headers, String expires_at, int max_bytes) {}
