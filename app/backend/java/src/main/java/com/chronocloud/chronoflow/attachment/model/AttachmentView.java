package com.chronocloud.chronoflow.attachment.model;

import java.time.OffsetDateTime;

/** Wire shape embedded in event and todo responses. */
public record AttachmentView(long id, String file_name, String content_type, int size_bytes,
        boolean image, String url, OffsetDateTime created_at) {}
