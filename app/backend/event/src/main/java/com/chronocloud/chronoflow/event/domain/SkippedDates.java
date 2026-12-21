package com.chronocloud.chronoflow.event.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.TreeSet;

/** Normalizes the stored skip list and rejects malformed root JSON. */
public final class SkippedDates {
    private SkippedDates() {}

    public static TreeSet<String> read(ObjectMapper mapper, String current) {
        TreeSet<String> dates = new TreeSet<>();
        if (current == null || current.isBlank()) return dates;
        try {
            JsonNode existing = mapper.readTree(current);
            if (existing == null || !existing.isArray()) return dates;
            existing.forEach(value -> {
                if (!value.isTextual()) return;
                try {
                    dates.add(LocalDate.parse(value.asText()).toString());
                } catch (DateTimeParseException ignored) {
                    /* Legacy malformed date. */
                }
            });
        } catch (Exception exception) {
            throw new IllegalStateException("Invalid skipped_dates data", exception);
        }
        return dates;
    }

    public static String write(ObjectMapper mapper, TreeSet<String> dates) {
        try {
            return mapper.writeValueAsString(dates);
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }
}
