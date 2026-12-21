package com.chronocloud.chronoflow.event.service;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.SensitiveRecordCodec;
import com.chronocloud.chronoflow.event.model.EventBatchRequest;
import com.chronocloud.chronoflow.event.model.EventResponse;
import com.chronocloud.chronoflow.event.repository.EventBatchRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EventBatchService {
    private final EventBatchRepository batches;
    private final ObjectMapper mapper;
    private final EventService events;
    private final SensitiveRecordCodec codec;

    public EventBatchService(EventBatchRepository batches, ObjectMapper mapper, EventService events,
            SensitiveRecordCodec codec) {
        this.batches = batches;
        this.mapper = mapper;
        this.events = events;
        this.codec = codec;
    }

    @Transactional
    public List<EventResponse> create(long userId, EventBatchRequest request) {
        try {
            String payload = mapper.writeValueAsString(request.events());
            String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(payload.getBytes(StandardCharsets.UTF_8)));
            String protectedHash = codec.encryptBatchHash(userId, request.request_id(), hash);
            int inserted = batches.insert(userId, request.request_id(), protectedHash);
            var row = batches.lock(userId, request.request_id());
            String storedHash = codec.decryptBatchHash(userId, request.request_id(), row.payload_hash());
            if (!MessageDigest.isEqual(hash.getBytes(StandardCharsets.US_ASCII),
                    storedHash.getBytes(StandardCharsets.US_ASCII))) {
                throw ApiException.conflict("请求内容已变化，请重新提交");
            }
            if (inserted == 0) {
                List<Long> ids = mapper.readValue(row.event_ids(), new TypeReference<List<Long>>() {});
                return events.findManyWithAttachments(userId, ids);
            }
            List<EventResponse> created = new ArrayList<>();
            List<Long> ids = new ArrayList<>();
            for (var event : request.events()) {
                EventResponse saved = events.create(userId, event);
                created.add(saved);
                ids.add(saved.id());
            }
            batches.updateEventIds(userId, request.request_id(), mapper.writeValueAsString(ids));
            return created;
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Unable to process event batch", e);
        }
    }
}
