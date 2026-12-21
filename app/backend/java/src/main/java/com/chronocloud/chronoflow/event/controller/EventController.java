package com.chronocloud.chronoflow.event.controller;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.event.model.EventBatchRequest;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.model.EventResponse;
import com.chronocloud.chronoflow.event.model.SkipRequest;
import com.chronocloud.chronoflow.event.model.SkipResponse;
import com.chronocloud.chronoflow.event.service.EventBatchService;
import com.chronocloud.chronoflow.event.service.EventService;
import jakarta.validation.Valid;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class EventController {
    private final EventService service;
    private final EventBatchService batches;

    public EventController(EventService service, EventBatchService batches) {
        this.service = service;
        this.batches = batches;
    }

    @GetMapping("/events")
    public ResponseEntity<List<EventResponse>> list(
            @RequestParam(required = false) OffsetDateTime start,
            @RequestParam(required = false) OffsetDateTime end,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<EventResponse> page = service.list(userId(), start, end, limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping("/events")
    public EventResponse create(@Valid @RequestBody EventRequest body) {
        return service.create(userId(), body);
    }

    @PostMapping("/events/batch")
    public List<EventResponse> createBatch(@Valid @RequestBody EventBatchRequest body) {
        return batches.create(userId(), body);
    }

    @PutMapping("/events/{event_id}")
    public EventResponse update(@PathVariable long event_id, @Valid @RequestBody EventRequest body) {
        return service.update(userId(), event_id, body);
    }

    @DeleteMapping("/events/{event_id}")
    public DeleteResponse delete(@PathVariable long event_id) {
        return service.delete(userId(), event_id);
    }

    @PostMapping("/events/{event_id}/skip")
    public SkipResponse skip(@PathVariable long event_id, @Valid @RequestBody SkipRequest body) {
        return service.skip(userId(), event_id, body);
    }

    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw ApiException.unauthorized("Not authenticated");
    }
}
