package com.chronocloud.chronoflow.todo.model;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;

/** Typed partial update: a field present in the request can explicitly clear a nullable value. */
public record TodoPatch(String title, Boolean completed, OffsetDateTime due_at, String place_name,
                        Double latitude, Double longitude, List<Integer> attachment_ids,
                        Set<Field> present) {
    public enum Field { TITLE, COMPLETED, DUE_AT, PLACE_NAME, LATITUDE, LONGITUDE, ATTACHMENT_IDS }

    public boolean has(Field field) {
        return present != null && present.contains(field);
    }
}
