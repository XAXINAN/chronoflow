package com.chronocloud.chronoflow.event.model;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.OffsetDateTime;

/** Decrypted event data returned by persistence, before attachments are assembled. */
public record EventData(long id, long user_id, String title, OffsetDateTime start_at, OffsetDateTime end_at, String notes,
                        String place_name, String address, Double latitude, Double longitude,
                        JsonNode recurrence, Integer reminder_minutes, JsonNode skipped_dates) {}
