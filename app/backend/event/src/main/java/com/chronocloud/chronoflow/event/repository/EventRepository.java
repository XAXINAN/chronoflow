package com.chronocloud.chronoflow.event.repository;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.SensitiveRecordCodec;
import com.chronocloud.chronoflow.event.domain.RecurrenceRule;
import com.chronocloud.chronoflow.event.mapper.EventMapper;
import com.chronocloud.chronoflow.event.model.EventData;
import com.chronocloud.chronoflow.event.model.EventEntity;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.stereotype.Repository;

@Repository
public class EventRepository {
    private final EventMapper mapper;
    private final ObjectMapper json;
    private final SensitiveRecordCodec privateData;

    public EventRepository(EventMapper mapper, ObjectMapper json, SensitiveRecordCodec privateData) {
        this.mapper = mapper;
        this.json = json;
        this.privateData = privateData;
    }

    public List<EventData> list(long userId, OffsetDateTime start, OffsetDateTime end,
                                int limit, int offset) {
        return mapper.page(userId, start, end, limit, offset).stream().map(this::output).toList();
    }

    public List<EventData> findByIds(long userId, List<Long> ids) {
        if (ids == null || ids.isEmpty()) return List.of();
        return mapper.findByIds(userId, ids).stream().map(this::output).toList();
    }

    public long count(long userId, OffsetDateTime start, OffsetDateTime end) {
        return mapper.count(userId, start, end);
    }

    public long create(long userId, EventRequest body, String place, String recurrence) {
        EventEntity event = new EventEntity();
        event.id = mapper.nextId();
        event.userId = userId;
        event.startAt = body.start_at();
        event.endAt = body.end_at();
        event.protectedPayload = privateData.encryptEvent(userId, event.id.toString(),
                new SensitiveRecordCodec.EventValues(body.title().trim(), body.notes(), place,
                        body.address(), body.latitude(), body.longitude()));
        event.recurrence = recurrence;
        event.reminderMinutes = body.reminder_minutes();
        return mapper.create(event);
    }

    public int update(long userId, long id, EventRequest body, String place, String recurrence,
                      String skippedDates) {
        EventEntity current = require(userId, id, false);
        String payload = privateData.encryptEvent(userId, current.id.toString(),
                new SensitiveRecordCodec.EventValues(body.title().trim(), body.notes(), place,
                        body.address(), body.latitude(), body.longitude()));
        return mapper.updateEvent(userId, id, payload, body.start_at(), body.end_at(), recurrence, skippedDates,
                body.reminder_minutes());
    }

    public int delete(long userId, long id) {
        return mapper.delete(new QueryWrapper<EventEntity>().eq("id", id).eq("user_id", userId));
    }

    public void updateSkippedDates(long userId, long id, String dates) {
        mapper.updateSkippedDates(userId, id, dates);
    }

    public EventData find(long userId, long id) {
        return output(require(userId, id, false));
    }

    /** Locks the event row so rule changes and skip updates cannot interleave. */
    public EventData lock(long userId, long id) {
        return output(require(userId, id, true));
    }

    private EventEntity require(long userId, long id, boolean lock) {
        var query = new QueryWrapper<EventEntity>().eq("id", id).eq("user_id", userId);
        if (lock) query.last("FOR UPDATE");
        EventEntity event = mapper.selectOne(query);
        if (event == null) throw ApiException.notFound("Event not found");
        return event;
    }

    private EventData output(EventEntity event) {
        var values = privateData.decryptEvent(event.userId, event.id.toString(), event.protectedPayload);
        JsonNode recurrence = parseJson(event.recurrence);
        ZoneOffset offset = RecurrenceRule.anchorOffset(recurrence);
        OffsetDateTime startAt = event.startAt;
        OffsetDateTime endAt = event.endAt;
        if (offset != null) {
            if (startAt != null) startAt = startAt.toInstant().atOffset(offset);
            if (endAt != null) endAt = endAt.toInstant().atOffset(offset);
        }
        return new EventData(event.id, event.userId, values.title(), startAt, endAt, values.notes(),
                values.placeName(), values.address(), values.latitude(), values.longitude(),
                RecurrenceRule.withoutAnchorOffset(recurrence), event.reminderMinutes,
                parseJson(event.skippedDates));
    }

    private JsonNode parseJson(String value) {
        if (value == null) return null;
        try {
            return json.readValue(value, JsonNode.class);
        } catch (Exception exception) {
            throw new IllegalStateException("Invalid event JSON data", exception);
        }
    }
}
