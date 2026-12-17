package com.chronocloud.chronoflow.event.repository;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.chronocloud.chronoflow.event.mapper.EventMapper;
import com.chronocloud.chronoflow.event.model.EventEntity;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class EventRepository {
    private final EventMapper mapper;
    private final ObjectMapper json;

    public EventRepository(EventMapper mapper, ObjectMapper json) {
        this.mapper = mapper;
        this.json = json;
    }

    public List<Map<String, Object>> list(long userId, OffsetDateTime start, OffsetDateTime end,
                                          int limit, int offset) {
        return mapper.page(userId, start, end, limit, offset).stream().map(this::output).toList();
    }

    public long count(long userId, OffsetDateTime start, OffsetDateTime end) {
        return mapper.count(userId, start, end);
    }

    public long create(long userId, EventRequest body, String place, String recurrence) {
        EventEntity event = new EventEntity();
        event.userId = userId; event.title = body.title().trim(); event.startAt = body.start_at();
        event.endAt = body.end_at(); event.notes = body.notes(); event.placeName = place; event.address = body.address();
        event.latitude = body.latitude(); event.longitude = body.longitude(); event.recurrence = recurrence;
        event.reminderMinutes = body.reminder_minutes();
        return mapper.create(event);
    }

    public int update(long userId, long id, EventRequest body, String place, String recurrence,
                      String skippedDates) {
        return mapper.update(null, new UpdateWrapper<EventEntity>().eq("id", id).eq("user_id", userId)
                .set("title", body.title().trim()).set("start_at", body.start_at()).set("end_at", body.end_at())
                .set("notes", body.notes())
                .set("place_name", place).set("address", body.address()).set("latitude", body.latitude())
                .set("longitude", body.longitude()).set("recurrence", recurrence)
                .set("skipped_dates", skippedDates)
                .set("reminder_minutes", body.reminder_minutes()).setSql("updated_at=now()"));
    }

    public int delete(long userId, long id) {
        return mapper.delete(new QueryWrapper<EventEntity>().eq("id", id).eq("user_id", userId));
    }

    public String lockSkippedDates(long userId, long id) {
        return lock(userId, id).skippedDates;
    }

    /** Locks the event row so rule changes and skip updates cannot interleave. */
    public EventEntity lock(long userId, long id) {
        return require(userId, id, true);
    }

    public void updateSkippedDates(long userId, long id, String dates) {
        mapper.update(null, new UpdateWrapper<EventEntity>().eq("id", id).eq("user_id", userId)
                .set("skipped_dates", dates).setSql("updated_at=now()"));
    }

    public Map<String, Object> find(long userId, long id) {
        return output(require(userId, id, false));
    }

    private EventEntity require(long userId, long id, boolean lock) {
        var query = new QueryWrapper<EventEntity>().eq("id", id).eq("user_id", userId);
        if (lock) query.last("FOR UPDATE");
        EventEntity event = mapper.selectOne(query);
        if (event == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Event not found");
        return event;
    }

    private Map<String, Object> output(EventEntity event) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", event.id); result.put("user_id", event.userId); result.put("title", event.title);
        result.put("start_at", event.startAt); result.put("end_at", event.endAt); result.put("notes", event.notes); result.put("place_name", event.placeName);
        result.put("address", event.address); result.put("latitude", event.latitude); result.put("longitude", event.longitude);
        result.put("recurrence", parseJson(event.recurrence)); result.put("reminder_minutes", event.reminderMinutes);
        result.put("skipped_dates", parseJson(event.skippedDates));
        return result;
    }

    private Object parseJson(String value) {
        if (value == null) return null;
        try { return json.readValue(value, Object.class); }
        catch (Exception exception) { throw new IllegalStateException("Invalid event JSON data", exception); }
    }
}
