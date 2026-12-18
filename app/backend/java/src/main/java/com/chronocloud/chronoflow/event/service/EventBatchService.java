package com.chronocloud.chronoflow.event.service;

import com.chronocloud.chronoflow.event.model.EventBatchRequest;
import com.chronocloud.chronoflow.event.repository.EventRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class EventBatchService {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final EventService events;
    private final EventRepository repository;

    public EventBatchService(JdbcTemplate jdbc, ObjectMapper mapper, EventService events, EventRepository repository) {
        this.jdbc = jdbc; this.mapper = mapper; this.events = events; this.repository = repository;
    }

    @Transactional
    public List<Map<String, Object>> create(long userId, EventBatchRequest request) {
        try {
            String payload = mapper.writeValueAsString(request.events());
            String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(payload.getBytes(StandardCharsets.UTF_8)));
            int inserted = jdbc.update("INSERT INTO event_batch_requests (user_id, request_id, payload_hash, event_ids) VALUES (?, ?, ?, '[]') ON CONFLICT (user_id, request_id) DO NOTHING", userId, request.request_id(), hash);
            var row = jdbc.queryForMap("SELECT payload_hash, event_ids FROM event_batch_requests WHERE user_id = ? AND request_id = ? FOR UPDATE", userId, request.request_id());
            if (!hash.equals(row.get("payload_hash"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "请求内容已变化，请重新提交");
            if (inserted == 0) {
                List<Long> ids = mapper.readValue((String) row.get("event_ids"), new TypeReference<List<Long>>() {});
                List<Map<String, Object>> existing = new ArrayList<>();
                for (Long id : ids) existing.add(repository.find(userId, id));
                return existing;
            }
            List<Map<String, Object>> created = new ArrayList<>();
            List<Long> ids = new ArrayList<>();
            for (var event : request.events()) {
                if (event.attachment_ids() != null && !event.attachment_ids().isEmpty()) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "批量添加暂不支持附件");
                Map<String, Object> saved = events.create(userId, event);
                created.add(saved);
                ids.add(((Number) saved.get("id")).longValue());
            }
            jdbc.update("UPDATE event_batch_requests SET event_ids = ? WHERE user_id = ? AND request_id = ?", mapper.writeValueAsString(ids), userId, request.request_id());
            return created;
        } catch (ResponseStatusException e) { throw e; }
        catch (Exception e) { throw new IllegalStateException("Unable to process event batch", e); }
    }
}
