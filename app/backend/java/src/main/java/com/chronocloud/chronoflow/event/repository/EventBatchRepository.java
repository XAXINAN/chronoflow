package com.chronocloud.chronoflow.event.repository;

import com.chronocloud.chronoflow.event.mapper.EventBatchMapper;
import org.springframework.stereotype.Repository;

@Repository
public class EventBatchRepository {
    private final EventBatchMapper mapper;

    public EventBatchRepository(EventBatchMapper mapper) {
        this.mapper = mapper;
    }

    public int insert(long userId, String requestId, String payloadHash) {
        return mapper.insert(userId, requestId, payloadHash);
    }

    public EventBatchMapper.Row lock(long userId, String requestId) {
        var rows = mapper.lock(userId, requestId);
        if (rows.isEmpty()) throw new IllegalStateException("event batch row is missing");
        return rows.getFirst();
    }

    public void updateEventIds(long userId, String requestId, String eventIds) {
        mapper.updateEventIds(userId, requestId, eventIds);
    }
}
