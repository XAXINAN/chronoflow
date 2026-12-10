package com.chronocloud.chronoflow.event.service;

import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.model.SkipRequest;
import com.chronocloud.chronoflow.event.repository.EventRepository;


import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Service
public class EventService {
    private final EventRepository repository;
    private final ObjectMapper mapper;

    public EventService(EventRepository repository, ObjectMapper mapper) {
        this.repository = repository;
        this.mapper = mapper;
    }

    public List<Map<String, Object>> list(long userId, OffsetDateTime start, OffsetDateTime end) {
        return repository.list(userId, start, end);
    }

    public Map<String, Object> create(long userId, EventRequest body) {
        long id = repository.create(userId, body, trimPlace(body.place_name()), recurrence(body.recurrence()));
        return repository.find(userId, id);
    }

    public Map<String, Object> update(long userId, long event_id, EventRequest body) {
        int changed = repository.update(userId, event_id, body, trimPlace(body.place_name()), recurrence(body.recurrence()));
        if (changed == 0) throw notFound();
        return repository.find(userId, event_id);
    }

    public Map<String, Object> delete(long userId, long event_id) {
        if (repository.delete(userId, event_id) == 0) throw notFound();
        return Map.of("deleted", true);
    }

    @Transactional
    public Map<String, Object> skip(long userId, long event_id, SkipRequest body) {
        try { LocalDate.parse(body.date()); }
        catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "日期无效");
        }
        String current = repository.lockSkippedDates(userId, event_id);
        TreeSet<String> dates = new TreeSet<>();
        try {
            JsonNode existing = mapper.readTree(current == null ? "[]" : current);
            existing.forEach(value -> dates.add(value.asText()));
        } catch (Exception exception) {
            throw new IllegalStateException("Invalid skipped_dates data", exception);
        }
        boolean skipped = body.skipped() == null || body.skipped();
        if (skipped) dates.add(body.date()); else dates.remove(body.date());
        repository.updateSkippedDates(userId, event_id, toJson(List.copyOf(dates)));
        return Map.of("event_id", event_id, "date", body.date(), "skipped", skipped);
    }

    private String toJson(Object value) {
        try { return mapper.writeValueAsString(value); }
        catch (Exception exception) { throw new IllegalStateException(exception); }
    }

    private String recurrence(JsonNode value) {
        if (value == null || value.isNull()) return null;
        if (!value.isObject()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "重复规则无效");
        JsonNode interval = value.get("interval"), unit = value.get("unit"), endType = value.get("end_type"), endValue = value.get("end_value");
        if (interval == null || !interval.isIntegralNumber() || !interval.canConvertToInt() || interval.asInt() < 1 || interval.asInt() > 10000
                || unit == null || !List.of("day", "week", "month", "year").contains(unit.asText())
                || endType == null || !List.of("date", "count").contains(endType.asText()) || endValue == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "重复规则无效");
        }
        if ("date".equals(endType.asText())) {
            try { if (!endValue.isTextual()) throw new DateTimeParseException("invalid", "", 0); LocalDate.parse(endValue.asText()); }
            catch (DateTimeParseException exception) { throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "结束日期无效"); }
        } else if (!endValue.isIntegralNumber() || !endValue.canConvertToInt() || endValue.asInt() < 1 || endValue.asInt() > 10000) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "重复次数必须为 1 到 10000");
        }
        var normalized = mapper.createObjectNode();
        normalized.put("interval", interval.asInt());
        normalized.put("unit", unit.asText());
        normalized.put("end_type", endType.asText());
        normalized.set("end_value", endValue.deepCopy());
        return normalized.toString();
    }

    private String trimPlace(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        if (trimmed.isEmpty()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "不能为空");
        return trimmed;
    }
    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "Event not found"); }

}
