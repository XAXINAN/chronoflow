package com.chronocloud.chronoflow.event.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.event.model.EventEntity;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.model.SkipRequest;
import com.chronocloud.chronoflow.event.repository.EventRepository;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Service
public class EventService {
    /** Upper bound for stored skip dates; prevents unbounded JSON growth. */
    static final int MAX_SKIPPED_DATES = 500;

    private final EventRepository repository;
    private final ObjectMapper mapper;
    private final AttachmentService attachments;

    public EventService(EventRepository repository, ObjectMapper mapper, AttachmentService attachments) {
        this.repository = repository;
        this.mapper = mapper;
        this.attachments = attachments;
    }

    public Pagination.PageResult<Map<String, Object>> list(long userId, OffsetDateTime start,
            OffsetDateTime end, Integer limit, Integer offset) {
        var page = Pagination.page(limit, offset);
        long total = repository.count(userId, start, end);
        List<Map<String, Object>> items = repository.list(userId, start, end, page.limit(), page.offset());
        return page.result(attachToItems(userId, items), total);
    }

    @Transactional
    public Map<String, Object> create(long userId, EventRequest body) {
        long id = createInternal(userId, body);
        attachments.bindNewEvent(userId, id, body.attachment_ids());
        return withAttachments(userId, repository.find(userId, id));
    }

    /**
     * 仅供同类与文件导入批量保存复用：不开启新事务、不处理附件，
     * 由调用方控制事务边界（批量导入按 50 条一批在外层事务中调用）。
     */
    public long createInternal(long userId, EventRequest body) {
        String place = trimPlace(body.place_name());
        validatePlace(place, body.latitude(), body.longitude());
        validateEnd(body);
        return repository.create(userId, body, place,
                recurrence(body.recurrence(), body.start_at()));
    }

    /** 结束时间为可选；填写时不得早于开始时间。 */
    private void validateEnd(EventRequest body) {
        if (body.end_at() != null && body.end_at().isBefore(body.start_at())) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "结束时间不能早于开始时间");
        }
    }

    /**
     * Rule changes are reconciled with the stored skip list: dates that are no
     * longer occurrences of the new rule are dropped instead of silently
     * hiding occurrences of the new rule.
     */
    @Transactional
    public Map<String, Object> update(long userId, long event_id, EventRequest body) {
        String place = trimPlace(body.place_name());
        validatePlace(place, body.latitude(), body.longitude());
        validateEnd(body);
        String recurrence = recurrence(body.recurrence(), body.start_at());
        EventEntity current = repository.lock(userId, event_id);
        JsonNode rule = storedRule(recurrence);
        TreeSet<String> reconciled = new TreeSet<>();
        for (String date : normalizeSkipped(current.skippedDates)) {
            if (isOccurrence(body.start_at(), rule, LocalDate.parse(date))) reconciled.add(date);
        }
        repository.update(userId, event_id, body, place, recurrence,
                toJson(List.copyOf(reconciled)));
        attachments.bindToEvent(userId, event_id, body.attachment_ids());
        return withAttachments(userId, repository.find(userId, event_id));
    }

    @Transactional
    public Map<String, Object> delete(long userId, long event_id) {
        repository.lock(userId, event_id);
        attachments.queueForEvent(userId, event_id);
        if (repository.delete(userId, event_id) == 0) throw notFound();
        return Map.of("deleted", true);
    }

    @Transactional
    public Map<String, Object> skip(long userId, long event_id, SkipRequest body) {
        LocalDate date;
        try { date = LocalDate.parse(body.date()); }
        catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "日期无效");
        }
        EventEntity event = repository.lock(userId, event_id);
        if (!isOccurrence(event.startAt, storedRule(event.recurrence), date)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "该日期不是重复日程的发生日期");
        }
        TreeSet<String> dates = normalizeSkipped(event.skippedDates);
        boolean skipped = body.skipped() == null || body.skipped();
        String key = date.toString();
        if (skipped) {
            if (!dates.contains(key) && dates.size() >= MAX_SKIPPED_DATES) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                        "跳过日期数量已达上限（" + MAX_SKIPPED_DATES + " 天）");
            }
            dates.add(key);
        } else {
            dates.remove(key);
        }
        repository.updateSkippedDates(userId, event_id, toJson(List.copyOf(dates)));
        return Map.of("event_id", event_id, "date", body.date(), "skipped", skipped);
    }

    /**
     * Parses and normalizes a skip list. Invalid date strings left behind by
     * older clients are discarded instead of breaking the whole event.
     */
    private TreeSet<String> normalizeSkipped(String current) {
        TreeSet<String> dates = new TreeSet<>();
        if (current == null || current.isBlank()) return dates;
        try {
            JsonNode existing = mapper.readTree(current);
            if (existing == null || !existing.isArray()) return dates;
            existing.forEach(value -> {
                if (!value.isTextual()) return;
                try { dates.add(LocalDate.parse(value.asText()).toString()); }
                catch (DateTimeParseException ignored) { /* Legacy malformed date. */ }
            });
        } catch (Exception exception) {
            throw new IllegalStateException("Invalid skipped_dates data", exception);
        }
        return dates;
    }

    private JsonNode storedRule(String recurrence) {
        if (recurrence == null || recurrence.isBlank()) return null;
        try { return mapper.readTree(recurrence); }
        catch (Exception exception) { return null; }
    }

    /**
     * Timezone-aware check that {@code date} is an occurrence of the event rule.
     * The date is compared in the offset carried by {@code startAt}, matching the
     * mobile client's local-date comparison.
     */
    static boolean isOccurrence(OffsetDateTime startAt, JsonNode rule, LocalDate date) {
        if (startAt == null || date == null) return false;
        LocalDate start = startAt.toLocalDate();
        if (date.isBefore(start)) return false;
        if (rule == null || rule.isNull()) return date.equals(start);
        int interval;
        try { interval = rule.path("interval").asInt(0); }
        catch (Exception exception) { return false; }
        String unit = rule.path("unit").asText("");
        if (interval < 1 || interval > 10000) return false;
        long index;
        switch (unit) {
            case "day" -> {
                long days = ChronoUnit.DAYS.between(start, date);
                if (days % interval != 0) return false;
                index = days / interval;
            }
            case "week" -> {
                long days = ChronoUnit.DAYS.between(start, date);
                long step = (long) interval * 7;
                if (days % step != 0) return false;
                index = days / step;
            }
            case "month" -> {
                long months = ChronoUnit.MONTHS.between(start.withDayOfMonth(1), date.withDayOfMonth(1));
                if (months < 0 || months % interval != 0) return false;
                index = months / interval;
                if (date.getDayOfMonth() != Math.min(start.getDayOfMonth(), date.lengthOfMonth())) return false;
            }
            case "year" -> {
                long months = ChronoUnit.MONTHS.between(start.withDayOfMonth(1), date.withDayOfMonth(1));
                long step = (long) interval * 12;
                if (months < 0 || months % step != 0) return false;
                index = months / step;
                if (date.getMonth() != start.getMonth()) return false;
                if (date.getDayOfMonth() != Math.min(start.getDayOfMonth(), date.lengthOfMonth())) return false;
            }
            default -> { return false; }
        }
        JsonNode endType = rule.get("end_type"), endValue = rule.get("end_value");
        if (endType == null || endValue == null) return true;
        if ("date".equals(endType.asText())) {
            try { return !date.isAfter(LocalDate.parse(endValue.asText())); }
            catch (Exception exception) { return false; }
        }
        if ("count".equals(endType.asText())) {
            if (!endValue.canConvertToInt()) return false;
            return index < endValue.asInt();
        }
        return true;
    }

    private String toJson(Object value) {
        try { return mapper.writeValueAsString(value); }
        catch (Exception exception) { throw new IllegalStateException(exception); }
    }

    private String recurrence(JsonNode value, OffsetDateTime startAt) {
        if (value == null || value.isNull()) return null;
        if (!value.isObject()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "重复规则无效");
        JsonNode interval = value.get("interval"), unit = value.get("unit"), endType = value.get("end_type"), endValue = value.get("end_value");
        if (interval == null || !interval.isIntegralNumber() || !interval.canConvertToInt() || interval.asInt() < 1 || interval.asInt() > 10000
                || unit == null || !List.of("day", "week", "month", "year").contains(unit.asText())
                || endType == null || !List.of("date", "count").contains(endType.asText()) || endValue == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "重复规则无效");
        }
        if ("date".equals(endType.asText())) {
            LocalDate end;
            try {
                if (!endValue.isTextual()) throw new DateTimeParseException("invalid", "", 0);
                end = LocalDate.parse(endValue.asText());
            } catch (DateTimeParseException exception) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "结束日期无效");
            }
            if (end.isBefore(startAt.toLocalDate())) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "重复日程结束日期不能早于开始日期");
            }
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

    /** 地点是选填项；空白字符串与未提供等价。 */
    private String trimPlace(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private void validatePlace(String place, Double latitude, Double longitude) {
        if ((latitude == null) != (longitude == null)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "地点坐标需同时提供");
        }
        if (latitude != null && place == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "包含坐标时必须填写地点名称");
        }
    }

    private Map<String, Object> withAttachments(long userId, Map<String, Object> item) {
        Object id = item.get("id");
        Map<String, Object> result = new java.util.LinkedHashMap<>(item);
        result.put("attachments", id instanceof Number number
                ? attachments.viewsForEvent(userId, number.longValue())
                : List.<AttachmentView>of());
        return result;
    }

    private List<Map<String, Object>> attachToItems(long userId, List<Map<String, Object>> items) {
        List<Long> ids = items.stream()
                .map(item -> item.get("id"))
                .filter(Number.class::isInstance)
                .map(id -> ((Number) id).longValue())
                .toList();
        Map<Long, List<AttachmentView>> views = attachments.viewsForEvents(userId, ids);
        List<Map<String, Object>> enriched = new java.util.ArrayList<>(items.size());
        for (Map<String, Object> item : items) {
            Object id = item.get("id");
            Map<String, Object> result = new java.util.LinkedHashMap<>(item);
            result.put("attachments", id instanceof Number number
                    ? views.getOrDefault(number.longValue(), List.of())
                    : List.of());
            enriched.add(result);
        }
        return enriched;
    }

    private ResponseStatusException notFound() { return new ResponseStatusException(HttpStatus.NOT_FOUND, "Event not found"); }

}
