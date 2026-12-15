package com.chronocloud.chronoflow.todo.controller;

import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.todo.model.TodoRequest;
import com.chronocloud.chronoflow.todo.model.TodoResponse;
import com.chronocloud.chronoflow.todo.service.TodoService;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class TodoController {
    private final TodoService service;
    public TodoController(TodoService service) { this.service = service; }

    /**
     * Lists todos. The body stays a JSON array; {@code limit}/{@code offset} are
     * optional and truncation is reported through X-Total-Count / X-Has-More.
     */
    @GetMapping("/todos")
    public ResponseEntity<List<TodoResponse>> list(
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<TodoResponse> page = service.list(currentUserId(), limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }
    @PostMapping("/todos")
    public TodoResponse create(@RequestBody TodoRequest body) { return service.create(currentUserId(), body); }
    @PatchMapping("/todos/{todoId}")
    public TodoResponse update(@PathVariable long todoId, @RequestBody Map<String, Object> body) {
        return service.update(currentUserId(), todoId, body);
    }
    @DeleteMapping("/todos/{todoId}")
    public Map<String, Boolean> delete(@PathVariable long todoId) { return service.delete(currentUserId(), todoId); }

    private static long currentUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long userId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing bearer token");
        }
        return userId;
    }
}
