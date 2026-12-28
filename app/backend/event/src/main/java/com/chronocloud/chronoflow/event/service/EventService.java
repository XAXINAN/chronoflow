package com.chronocloud.chronoflow.event.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.event.domain.OccurrenceCalculator;
import com.chronocloud.chronoflow.event.domain.RecurrenceRule;
import com.chronocloud.chronoflow.event.domain.SkippedDates;
import com.chronocloud.chronoflow.event.model.EventBatchItem;
import com.chronocloud.chronoflow.event.model.EventData;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.model.EventResponse;
import com.chronocloud.chronoflow.event.model.SkipRequest;
import com.chronocloud.chronoflow.event.model.SkipResponse;
import com.chronocloud.chronoflow.event.repository.EventRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EventService {
    static final int MAX_SKIPPED_DATES = 500;

    private final EventRepository repository;
    private final ObjectMapper mapper;
    private final AttachmentService attachments;

    public EventService(EventRepository repository, ObjectMapper mapper, AttachmentService attachments) {
        this.repository = repository;
        this.mapper = mapper;
        this.attachments = attachments;
    }

    public Pagination.PageResult<EventResponse> list(long userId, OffsetDateTime start,
            OffsetDateTime end, Integer limit, Integer offset) {
        var page = Pagination.page(limit, offset);
        long total = repository.count(userId, start, end);
        List<EventResponse> items = repository.list(userId, start, end, page.limit(), page.offset())
                .stream().map(data -> response(data, List.of())).toList();
        Map<Long, List<AttachmentView>> views = attachments.viewsForEvents(userId,
                items.stream().map(EventResponse::id).toList());
        return page.result(items.stream()
                .map(event -> event.withAttachments(views.getOrDefault(event.id(), List.of())))
                .toList(), total);
    }

    public EventResponse findWithAttachments(long userId, long eventId) {
        return withAttachments(userId, repository.find(userId, eventId));
    }

    public List<EventResponse> findManyWithAttachments(long userId, List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        Map<Long, EventData> byId = new LinkedHashMap<>();
        for (EventData data : repository.findByIds(userId, ids)) byId.put(data.id(), data);
        Map<Long, List<AttachmentView>> views = attachments.viewsForEvents(userId, ids);
        List<EventResponse> result = new ArrayList<>(ids.size());
        for (Long id : ids) {
            EventData data = byId.get(id);
            if (data == null) throw ApiException.notFound("Event not found");
            result.add(response(data, views.getOrDefault(id, List.of())));
        }
        return result;
    }

    @Transactional
    public EventResponse create(long userId, EventRequest body) {
        return createEvent(userId, body, body.attachment_ids());
    }

    /** Batch creation path: never binds attachments (TR-DOMAIN-03 / TR-AI-04). */
    @Transactional
    public EventResponse createWithoutAttachments(long userId, EventBatchItem item) {
        return createEvent(userId, item.toEventRequest(), null);
    }

    private EventResponse createEvent(long userId, EventRequest body, List<Integer> attachmentIds) {
        validateTimeRange(body.start_at(), body.end_at());
        OffsetDateTime anchor = anchor(body.start_at(), body.end_at());
        String place = trimPlace(body.place_name());
        validatePlace(place, body.latitude(), body.longitude());
        RecurrenceRule rule = RecurrenceRule.parse(body.recurrence(), anchor);
        String recurrence = RecurrenceRule.toStoredJson(mapper, rule, anchor);
        long id = repository.create(userId, body, place, recurrence);
        if (attachmentIds != null) attachments.bindNewEvent(userId, id, attachmentIds);
        return findWithAttachments(userId, id);
    }

    @Transactional
    public EventResponse update(long userId, long eventId, EventRequest body) {
        validateTimeRange(body.start_at(), body.end_at());
        OffsetDateTime anchor = anchor(body.start_at(), body.end_at());
        String place = trimPlace(body.place_name());
        validatePlace(place, body.latitude(), body.longitude());
        RecurrenceRule rule = RecurrenceRule.parse(body.recurrence(), anchor);
        String recurrence = RecurrenceRule.toStoredJson(mapper, rule, anchor);
        EventData current = repository.lock(userId, eventId);
        TreeSet<String> reconciled = new TreeSet<>();
        for (String date : SkippedDates.read(mapper, current.skipped_dates() == null ? null : current.skipped_dates().toString())) {
            if (OccurrenceCalculator.isOccurrence(anchor, rule, LocalDate.parse(date))) reconciled.add(date);
        }
        repository.update(userId, eventId, body, place, recurrence, SkippedDates.write(mapper, reconciled));
        attachments.bindToEvent(userId, eventId, body.attachment_ids());
        return findWithAttachments(userId, eventId);
    }

    @Transactional
    public DeleteResponse delete(long userId, long eventId) {
        repository.lock(userId, eventId);
        attachments.queueForEvent(userId, eventId);
        if (repository.delete(userId, eventId) == 0) throw ApiException.notFound("Event not found");
        return new DeleteResponse(true);
    }

    @Transactional
    public SkipResponse skip(long userId, long eventId, SkipRequest body) {
        LocalDate date;
        try {
            date = LocalDate.parse(body.date());
        } catch (DateTimeParseException exception) {
            throw ApiException.unprocessable("日期无效");
        }
        EventData event = repository.lock(userId, eventId);
        OffsetDateTime anchor = anchor(event.start_at(), event.end_at());
        if (!OccurrenceCalculator.isOccurrence(anchor, storedRule(event.recurrence(), anchor), date)) {
            throw ApiException.unprocessable("该日期不是重复日程的发生日期");
        }
        TreeSet<String> dates = SkippedDates.read(mapper, event.skipped_dates() == null ? null : event.skipped_dates().toString());
        boolean skipped = body.skipped() == null || body.skipped();
        String key = date.toString();
        if (skipped) {
            if (!dates.contains(key) && dates.size() >= MAX_SKIPPED_DATES) {
                throw ApiException.unprocessable("跳过日期数量已达上限（" + MAX_SKIPPED_DATES + " 天）");
            }
            dates.add(key);
        } else {
            dates.remove(key);
        }
        repository.updateSkippedDates(userId, eventId, SkippedDates.write(mapper, dates));
        return new SkipResponse(eventId, body.date(), skipped);
    }

    private RecurrenceRule storedRule(JsonNode rule, OffsetDateTime startAt) {
        if (rule == null || rule.isNull()) return null;
        try {
            return RecurrenceRule.parseStored(rule, startAt);
        } catch (Exception exception) {
            return null;
        }
    }

    static String trimPlace(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private void validatePlace(String place, Double latitude, Double longitude) {
        if ((latitude == null) != (longitude == null)) {
            throw ApiException.unprocessable("地点坐标需同时提供");
        }
        if (latitude != null && place == null) {
            throw ApiException.unprocessable("包含坐标时必须填写地点名称");
        }
    }

    private static OffsetDateTime anchor(OffsetDateTime startAt, OffsetDateTime endAt) {
        return startAt != null ? startAt : endAt;
    }

    private static void validateTimeRange(OffsetDateTime startAt, OffsetDateTime endAt) {
        if (startAt == null && endAt == null) {
            throw ApiException.unprocessable("开始时间和结束时间至少填写一项");
        }
        if (startAt != null && endAt != null && endAt.isBefore(startAt)) {
            throw ApiException.unprocessable("结束时间不能早于开始时间");
        }
    }

    private EventResponse withAttachments(long userId, EventData data) {
        return response(data, attachments.viewsForEvent(userId, data.id()));
    }

    private static EventResponse response(EventData data, List<AttachmentView> views) {
        return new EventResponse(data.id(), data.user_id(), data.title(), data.start_at(), data.end_at(), data.notes(),
                data.place_name(), data.address(), data.latitude(), data.longitude(), data.recurrence(),
                data.reminder_minutes(), data.skipped_dates(), views);
    }
}
