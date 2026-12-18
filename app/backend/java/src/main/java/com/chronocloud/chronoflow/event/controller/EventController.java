package com.chronocloud.chronoflow.event.controller;

import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.model.EventBatchRequest;
import com.chronocloud.chronoflow.event.service.EventBatchService;
import com.chronocloud.chronoflow.event.model.SkipRequest;
import com.chronocloud.chronoflow.event.service.EventService;

import jakarta.validation.Valid;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class EventController {
    private final EventService service;
    private final EventBatchService batches;
    public EventController(EventService service, EventBatchService batches) { this.service = service; this.batches = batches; }

    /**
     * Lists events with an optional time range. When {@code limit}/{@code offset}
     * are omitted the historical behaviour is kept (newest-first stable order,
     * bounded at 500 rows); truncation is reported by the X-Total-Count and
     * X-Has-More headers so clients can page explicitly.
     */
    @GetMapping("/events")
    public ResponseEntity<List<Map<String, Object>>> list(
            @RequestParam(required = false) OffsetDateTime start,
            @RequestParam(required = false) OffsetDateTime end,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<Map<String, Object>> page = service.list(userId(), start, end, limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }
    @PostMapping("/events")
    public Map<String, Object> create(@Valid @RequestBody EventRequest body) { return service.create(userId(), body); }
    @PostMapping("/events/batch")
    public List<Map<String, Object>> createBatch(@Valid @RequestBody EventBatchRequest body) { return batches.create(userId(), body); }
    @PutMapping("/events/{event_id}")
    public Map<String, Object> update(@PathVariable long event_id, @Valid @RequestBody EventRequest body) { return service.update(userId(), event_id, body); }
    @DeleteMapping("/events/{event_id}")
    public Map<String, Object> delete(@PathVariable long event_id) { return service.delete(userId(), event_id); }
    @PostMapping("/events/{event_id}/skip")
    public Map<String, Object> skip(@PathVariable long event_id, @Valid @RequestBody SkipRequest body) { return service.skip(userId(), event_id, body); }
    private long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof Long id) return id;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not authenticated");
    }

}
