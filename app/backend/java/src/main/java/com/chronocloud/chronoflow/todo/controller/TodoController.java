package com.chronocloud.chronoflow.todo.controller;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.todo.model.TodoPatchRequest;
import com.chronocloud.chronoflow.todo.model.TodoRequest;
import com.chronocloud.chronoflow.todo.model.TodoResponse;
import com.chronocloud.chronoflow.todo.service.TodoService;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class TodoController {
    private final TodoService service;

    public TodoController(TodoService service) {
        this.service = service;
    }

    @GetMapping("/todos")
    public ResponseEntity<List<TodoResponse>> list(
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer offset) {
        Pagination.PageResult<TodoResponse> page = service.list(currentUserId(), limit, offset);
        return ResponseEntity.ok().headers(page.headers()).body(page.items());
    }

    @PostMapping("/todos")
    public TodoResponse create(@RequestBody TodoRequest body) {
        return service.create(currentUserId(), body);
    }

    @PatchMapping("/todos/{todoId}")
    public TodoResponse update(@PathVariable long todoId, @RequestBody TodoPatchRequest body) {
        return service.update(currentUserId(), todoId, body.toPatch());
    }

    @DeleteMapping("/todos/{todoId}")
    public DeleteResponse delete(@PathVariable long todoId) {
        return service.delete(currentUserId(), todoId);
    }

    private static long currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof Long userId)) {
            throw ApiException.unauthorized("Missing bearer token");
        }
        return userId;
    }
}
