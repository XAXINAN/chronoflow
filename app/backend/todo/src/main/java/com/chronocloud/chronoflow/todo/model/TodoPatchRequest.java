package com.chronocloud.chronoflow.todo.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.OffsetDateTime;
import java.util.EnumSet;
import java.util.Set;
import java.util.List;

/** Jackson request model that preserves which fields were explicitly sent with a non-null value. */
public final class TodoPatchRequest {
    private final EnumSet<TodoPatch.Field> present = EnumSet.noneOf(TodoPatch.Field.class);
    private String title;
    private Boolean completed;
    private OffsetDateTime due_at;
    private String place_name;
    private Double latitude;
    private Double longitude;
    private List<Integer> attachment_ids;

    @JsonProperty("title") public void title(String value) { title = value; if (value != null) present.add(TodoPatch.Field.TITLE); }
    @JsonProperty("completed") public void completed(Boolean value) { completed = value; if (value != null) present.add(TodoPatch.Field.COMPLETED); }
    @JsonProperty("due_at") public void dueAt(JsonNode value) {
        try {
            if (value == null || value.isNull()) due_at = null;
            else if (value.isTextual()) due_at = OffsetDateTime.parse(value.asText());
            else throw new IllegalArgumentException("due_at must be an ISO-8601 string");
        } catch (Exception exception) {
            throw com.chronocloud.chronoflow.common.error.ApiException.unprocessable("时间必须包含时区");
        }
        if (due_at != null) present.add(TodoPatch.Field.DUE_AT);
    }
    @JsonProperty("place_name") public void placeName(String value) { place_name = value; if (value != null) present.add(TodoPatch.Field.PLACE_NAME); }
    @JsonProperty("latitude") public void latitude(Double value) { latitude = value; if (value != null) present.add(TodoPatch.Field.LATITUDE); }
    @JsonProperty("longitude") public void longitude(Double value) { longitude = value; if (value != null) present.add(TodoPatch.Field.LONGITUDE); }
    @JsonProperty("attachment_ids")
    public void attachmentIds(JsonNode value) {
        attachment_ids = parseAttachmentIds(value);
        if (attachment_ids != null) present.add(TodoPatch.Field.ATTACHMENT_IDS);
    }

    public TodoPatch toPatch() {
        return new TodoPatch(title, completed, due_at, place_name, latitude, longitude,
                attachment_ids, Set.copyOf(present));
    }

    private static List<Integer> parseAttachmentIds(JsonNode value) {
        if (value == null || value.isNull()) return null;
        if (!value.isArray()) throw com.chronocloud.chronoflow.common.error.ApiException.unprocessable("attachment_ids must be an array");
        List<Integer> ids = new java.util.ArrayList<>();
        for (JsonNode item : value) {
            if (!item.isIntegralNumber() || !item.canConvertToInt()) {
                throw com.chronocloud.chronoflow.common.error.ApiException.unprocessable("附件 ID 无效");
            }
            ids.add(item.asInt());
        }
        return ids;
    }
}
