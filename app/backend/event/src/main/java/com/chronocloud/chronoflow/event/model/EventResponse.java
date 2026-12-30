package com.chronocloud.chronoflow.event.model;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.OffsetDateTime;
import java.util.List;

public record EventResponse(long id, long user_id, String title, OffsetDateTime start_at, OffsetDateTime end_at, String notes,
                            String place_name, String address, Double latitude, Double longitude,
                            JsonNode recurrence, Integer reminder_minutes, JsonNode skipped_dates,
                            List<AttachmentView> attachments) {
    public EventResponse withAttachments(List<AttachmentView> values) {
        return new EventResponse(id, user_id, title, start_at, end_at, notes, place_name, address, latitude,
                longitude, recurrence, reminder_minutes, skipped_dates, values);
    }
}
