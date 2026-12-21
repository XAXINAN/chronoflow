package com.chronocloud.chronoflow.event.domain;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;

/** Validated, normalized recurrence rule independent of HTTP and persistence. */
public record RecurrenceRule(int interval, String unit, String endType, LocalDate endDate, Integer count) {
    private static final List<String> UNITS = List.of("day", "week", "month", "year");
    private static final List<String> END_TYPES = List.of("date", "count");

    public static RecurrenceRule parse(JsonNode value, OffsetDateTime startAt) {
        if (value == null || value.isNull()) return null;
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

    public String toJson(ObjectMapper mapper) {
        var node = mapper.createObjectNode();
        node.put("interval", interval);
        node.put("unit", unit);
        node.put("end_type", endType);
        if ("date".equals(endType)) node.put("end_value", endDate.toString());
        else node.put("end_value", count);
        return node.toString();
    }
}
