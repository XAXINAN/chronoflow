package com.chronocloud.chronoflow.attachment.model;

import java.time.LocalDate;
import java.time.OffsetDateTime;

public class AttachmentEntity {
    public Long id;
    public Long userId;
    public Long eventId;
    public Long todoId;
    public Long groupTodoId;
    public Long groupEventId;
    public LocalDate occurrenceDate;
    public String uploadId;
    public String objectKey;
    public String fileName;
    public String contentType;
    public Integer sizeBytes;
    public OffsetDateTime createdAt;
}
