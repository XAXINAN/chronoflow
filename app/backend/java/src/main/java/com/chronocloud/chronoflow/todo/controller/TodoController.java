package com.chronocloud.chronoflow.todo.controller;

import com.chronocloud.chronoflow.todo.model.TodoRequest;
import com.chronocloud.chronoflow.todo.model.TodoResponse;
import com.chronocloud.chronoflow.todo.service.TodoService;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class TodoController {
    private final TodoService service;
    public TodoController(TodoService service) { this.service = service; }

    @GetMapping("/todos")
    public List<TodoResponse> list() { return service.list(currentUserId()); }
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
