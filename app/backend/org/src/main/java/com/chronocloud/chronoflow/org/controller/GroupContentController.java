package com.chronocloud.chronoflow.org.controller;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.model.GroupRequests.EventReminderRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.FeedbackRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupEventRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupTodoRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.ReturnRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.TodoNudgeRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.TodoStateRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.EventReadStatusView;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupEventView;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupTodoView;
import com.chronocloud.chronoflow.org.model.GroupResponses.TodoMemberStateView;
import com.chronocloud.chronoflow.org.model.GroupResponses.TodoProgressView;
import com.chronocloud.chronoflow.org.service.GroupEventService;
import com.chronocloud.chronoflow.org.service.GroupTodoService;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class GroupContentController {
    private final GroupEventService events;
    private final GroupTodoService todos;

    public GroupContentController(GroupEventService events, GroupTodoService todos) {
        this.events = events;
        this.todos = todos;
    }

    @GetMapping("/groups/events")
    public ResponseEntity<List<GroupEventView>> feedEvents(
            @RequestParam(required = false) Long group_id,
            @RequestParam(required = false) OffsetDateTime start,
            @RequestParam(required = false) OffsetDateTime end,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        return page(events.list(userId(), group_id, start, end, limit, offset));
    }

    @GetMapping("/groups/{groupId}/events")
    public ResponseEntity<List<GroupEventView>> groupEvents(
            @PathVariable long groupId,
            @RequestParam(required = false) OffsetDateTime start,
            @RequestParam(required = false) OffsetDateTime end,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        return page(events.list(userId(), groupId, start, end, limit, offset));
    }

    @PostMapping("/groups/{groupId}/events")
    public GroupEventView createEvent(@PathVariable long groupId, @Valid @RequestBody GroupEventRequest body) {
        return events.create(userId(), groupId, body);
    }

    @GetMapping("/groups/events/{eventId}")
    public GroupEventView getEvent(
            @PathVariable long eventId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate occurrence_date) {
        return events.get(userId(), eventId, occurrence_date);
    }

    @PutMapping("/groups/events/{eventId}")
    public GroupEventView updateEvent(
            @PathVariable long eventId,
            @RequestParam(required = false, defaultValue = "series") String scope,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate occurrence_date,
            @Valid @RequestBody GroupEventRequest body) {
        return events.update(userId(), eventId, body, scope, occurrence_date);
    }

    @DeleteMapping("/groups/events/{eventId}")
    public DeleteResponse deleteEvent(
            @PathVariable long eventId,
            @RequestParam(required = false, defaultValue = "series") String scope,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate occurrence_date) {
        return events.delete(userId(), eventId, scope, occurrence_date);
    }

    @PostMapping("/groups/events/{eventId}/read")
    public GroupEventView markEventRead(
            @PathVariable long eventId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate occurrence_date) {
        return events.markRead(userId(), eventId, occurrence_date);
    }

    @GetMapping("/groups/events/{eventId}/read-status")
    public EventReadStatusView eventReadStatus(
            @PathVariable long eventId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate occurrence_date) {
        return events.readStatus(userId(), eventId, occurrence_date);
    }

    @PostMapping("/groups/events/{eventId}/nudge")
    public EventReadStatusView nudgeEvent(
            @PathVariable long eventId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate occurrence_date) {
        return events.nudge(userId(), eventId, occurrence_date);
    }

    @PutMapping("/groups/events/{eventId}/reminder")
    public GroupEventView setReminder(@PathVariable long eventId,
                                      @Valid @RequestBody EventReminderRequest body) {
        return events.setReminder(userId(), eventId, body);
    }

    @GetMapping("/groups/todos")
    public ResponseEntity<List<GroupTodoView>> feedTodos(
            @RequestParam(required = false) Long group_id,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        return page(todos.list(userId(), group_id, limit, offset));
    }

    @GetMapping("/groups/{groupId}/todos")
    public ResponseEntity<List<GroupTodoView>> groupTodos(
            @PathVariable long groupId,
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        return page(todos.list(userId(), groupId, limit, offset));
    }

    @PostMapping("/groups/{groupId}/todos")
    public GroupTodoView createTodo(@PathVariable long groupId, @Valid @RequestBody GroupTodoRequest body) {
        return todos.create(userId(), groupId, body);
    }

    @GetMapping("/groups/todos/{todoId}")
    public GroupTodoView getTodo(@PathVariable long todoId) {
        return todos.get(userId(), todoId);
    }

    @PutMapping("/groups/todos/{todoId}")
    public GroupTodoView updateTodo(@PathVariable long todoId, @Valid @RequestBody GroupTodoRequest body) {
        return todos.update(userId(), todoId, body);
    }

    @DeleteMapping("/groups/todos/{todoId}")
    public DeleteResponse deleteTodo(@PathVariable long todoId) {
        return todos.delete(userId(), todoId);
    }

    @PostMapping("/groups/todos/{todoId}/read")
    public GroupTodoView markTodoRead(@PathVariable long todoId) {
        return todos.markRead(userId(), todoId);
    }

    @PatchMapping("/groups/todos/{todoId}/state")
    public GroupTodoView setTodoState(@PathVariable long todoId, @Valid @RequestBody TodoStateRequest body) {
        return todos.setCompleted(userId(), todoId, body);
    }

    @GetMapping("/groups/todos/{todoId}/progress")
    public TodoProgressView todoProgress(@PathVariable long todoId) {
        return todos.progress(userId(), todoId);
    }

    @PostMapping("/groups/todos/{todoId}/nudge")
    public TodoProgressView nudgeTodo(@PathVariable long todoId,
                                      @Valid @RequestBody TodoNudgeRequest body) {
        return todos.nudge(userId(), todoId, body);
    }

    @PostMapping("/groups/todos/{todoId}/members/{targetUserId}/feedback")
    public TodoMemberStateView feedback(@PathVariable long todoId, @PathVariable long targetUserId,
                                        @Valid @RequestBody FeedbackRequest body) {
        return todos.feedback(userId(), todoId, targetUserId, body);
    }

    @PostMapping("/groups/todos/{todoId}/members/{targetUserId}/return")
    public TodoMemberStateView returnTodo(@PathVariable long todoId, @PathVariable long targetUserId,
                                          @Valid @RequestBody ReturnRequest body) {
        return todos.returnTodo(userId(), todoId, targetUserId, body);
    }

    private static <T> ResponseEntity<List<T>> page(Pagination.PageResult<T> page) {
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    private static long userId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long id)) {
            throw ApiException.unauthorized("Missing bearer token");
        }
        return id;
    }
}
