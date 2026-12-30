package com.chronocloud.chronoflow.event.model;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;

/**
 * A single event within a batch. Unlike {@link EventRequest} it deliberately
 * has no {@code attachment_ids}: batch creation never binds attachments
 * (TR-DOMAIN-03, TR-AI-04). Any {@code attachment_ids} sent by a client is
 * ignored because the field does not exist here.
 */
public record EventBatchItem(@NotBlank @Size(max=200) String title, OffsetDateTime start_at, OffsetDateTime end_at,
                             @Size(max=4000, message="备注长度不能超过 4000 个字符") String notes,
                             @Size(max=200) String place_name, @Size(max=500) String address,
                             @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
                             @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
                             JsonNode recurrence, @DecimalMin("0") @DecimalMax("525600") Integer reminder_minutes) {

    public EventRequest toEventRequest() {
        return new EventRequest(title, start_at, end_at, notes, place_name, address, latitude, longitude,
                recurrence, reminder_minutes, null);
    }
}
