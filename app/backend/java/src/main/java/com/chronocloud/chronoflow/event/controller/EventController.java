package com.chronocloud.chronoflow.event.controller;

import com.chronocloud.chronoflow.event.model.EventRequest;
import com.chronocloud.chronoflow.event.model.SkipRequest;
import com.chronocloud.chronoflow.event.service.EventService;

import jakarta.validation.Valid;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class EventController {
    private final EventService service;
    public EventController(EventService service) { this.service = service; }
    @GetMapping("/events")
    public List<Map<String, Object>> list(@RequestParam(required = false) OffsetDateTime start, @RequestParam(required = false) OffsetDateTime end) {
        return service.list(userId(), start, end);
    }
    @PostMapping("/events")
    public Map<String, Object> create(@Valid @RequestBody EventRequest body) { return service.create(userId(), body); }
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
