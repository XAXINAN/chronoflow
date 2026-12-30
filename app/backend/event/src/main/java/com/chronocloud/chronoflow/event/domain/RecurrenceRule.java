package com.chronocloud.chronoflow.event.domain;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;

/** Validated, normalized recurrence rule independent of HTTP and persistence. */
public record RecurrenceRule(int interval, String unit, String endType, LocalDate endDate, Integer count) {
    private static final List<String> UNITS = List.of("day", "week", "month", "year");
    private static final List<String> END_TYPES = List.of("date", "count");

    /**
     * Key under which the request's original zone offset is persisted so the
     * recurrence anchor / skip dates do not drift after a timestamptz round-trip
     * (H-09). The key is stripped again before the rule is returned to clients.
     */
    public static final String ANCHOR_OFFSET = "anchor_offset";

    public static RecurrenceRule parse(JsonNode value, OffsetDateTime startAt) {
        if (value == null || value.isNull()) return null;
        if (startAt == null) throw ApiException.unprocessable("重复日程至少需要开始时间或结束时间");
        if (!value.isObject()) throw ApiException.unprocessable("重复规则无效");
        JsonNode interval = value.get("interval");
        JsonNode unit = value.get("unit");
        JsonNode endType = value.get("end_type");
        JsonNode endValue = value.get("end_value");
        if (interval == null || !interval.isIntegralNumber() || !interval.canConvertToInt()
                || interval.asInt() < 1 || interval.asInt() > 10000
                || unit == null || !UNITS.contains(unit.asText())
                || endType == null || !END_TYPES.contains(endType.asText()) || endValue == null) {
            throw ApiException.unprocessable("重复规则无效");
        }
        if ("date".equals(endType.asText())) {
            LocalDate end;
            try {
                if (!endValue.isTextual()) throw new DateTimeParseException("invalid", "", 0);
                end = LocalDate.parse(endValue.asText());
            } catch (DateTimeParseException exception) {
                throw ApiException.unprocessable("结束日期无效");
            }
            if (end.isBefore(startAt.toLocalDate())) {
                throw ApiException.unprocessable("重复日程结束日期不能早于开始日期");
            }
            return new RecurrenceRule(interval.asInt(), unit.asText(), "date", end, null);
        }
        if (!endValue.isIntegralNumber() || !endValue.canConvertToInt()
                || endValue.asInt() < 1 || endValue.asInt() > 10000) {
            throw ApiException.unprocessable("重复次数必须为 1 到 10000");
        }
        return new RecurrenceRule(interval.asInt(), unit.asText(), "count", null, endValue.asInt());
    }

    public static RecurrenceRule parseStored(JsonNode value, OffsetDateTime startAt) {
        if (value == null || value.isNull()) return null;
        return parse(value, startAt);
    }

    public ObjectNode toNode(ObjectMapper mapper) {
        var node = mapper.createObjectNode();
        node.put("interval", interval);
        node.put("unit", unit);
        node.put("end_type", endType);
        if ("date".equals(endType)) node.put("end_value", endDate.toString());
        else node.put("end_value", count);
        return node;
    }

    public String toJson(ObjectMapper mapper) {
        return toNode(mapper).toString();
    }

    /** Rule JSON plus the original start offset, used only when persisting (H-09). */
    public static String toStoredJson(ObjectMapper mapper, RecurrenceRule rule, OffsetDateTime startAt) {
        if (rule == null) return null;
        ObjectNode node = rule.toNode(mapper);
        if (startAt != null && startAt.getOffset() != null) {
            node.put(ANCHOR_OFFSET, startAt.getOffset().toString());
        }
        return node.toString();
    }

    /** Returns the persisted original offset, or null when absent or malformed. */
    public static ZoneOffset anchorOffset(JsonNode stored) {
        if (stored == null || !stored.isObject() || !stored.has(ANCHOR_OFFSET)) return null;
        JsonNode value = stored.get(ANCHOR_OFFSET);
        if (value == null || !value.isTextual()) return null;
        try {
            return ZoneOffset.of(value.asText());
        } catch (DateTimeException exception) {
            return null;
        }
    }

    /** Strips the persisted offset key so the response keeps the clean rule. */
    public static JsonNode withoutAnchorOffset(JsonNode stored) {
        if (stored == null || !stored.isObject() || !stored.has(ANCHOR_OFFSET)) return stored;
        ObjectNode copy = ((ObjectNode) stored).deepCopy();
        copy.remove(ANCHOR_OFFSET);
        return copy;
    }
}
