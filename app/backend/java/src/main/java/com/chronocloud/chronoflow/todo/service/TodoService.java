package com.chronocloud.chronoflow.todo.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.todo.model.TodoRequest;
import com.chronocloud.chronoflow.todo.model.TodoResponse;
import com.chronocloud.chronoflow.todo.repository.TodoRepository;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

@org.springframework.stereotype.Service
public class TodoService {
    private final TodoRepository repository;
    private final AttachmentService attachments;

    public TodoService(TodoRepository repository, AttachmentService attachments) {
        this.repository = repository;
        this.attachments = attachments;
    }

    public Pagination.PageResult<TodoResponse> list(long userId, Integer limit, Integer offset) {
        var page = Pagination.page(limit, offset);
        long total = repository.count(userId);
        List<TodoResponse> items = repository.list(userId, page.limit(), page.offset());
        Map<Long, List<AttachmentView>> views = attachments.viewsForTodos(userId,
                items.stream().map(TodoResponse::id).toList());
        return page.result(items.stream()
                .map(todo -> todo.withAttachments(views.getOrDefault(todo.id(), List.of())))
                .toList(), total);
    }

    @Transactional
    public TodoResponse create(long userId, TodoRequest body) {
        validate(body.title(), body.due_at(), body.place_name(), body.latitude(), body.longitude());
        long id = repository.create(userId, body);
        attachments.bindNewTodo(userId, id, body.attachment_ids());
        return withAttachments(userId, repository.find(id, userId, false));
    }

    @Transactional
    public TodoResponse update(long userId, long todoId, Map<String, Object> body) {
        TodoResponse old = repository.find(todoId, userId, true);
        String title = body.containsKey("title") ? stringValue(body.get("title"), "title") : old.title();
        boolean completed = body.containsKey("completed") ? booleanValue(body.get("completed"), "completed") : old.completed();
        OffsetDateTime dueAt = body.containsKey("due_at") ? dateValue(body.get("due_at"), "due_at") : old.due_at();
        String place = body.containsKey("place_name") ? nullableString(body.get("place_name"), "place_name") : old.place_name();
        Double latitude = body.containsKey("latitude") ? nullableDouble(body.get("latitude")) : old.latitude();
        Double longitude = body.containsKey("longitude") ? nullableDouble(body.get("longitude")) : old.longitude();
        validate(title, dueAt, place, latitude, longitude);
        var values = new java.util.LinkedHashMap<String, Object>();
        if (body.containsKey("title")) values.put("title", title);
        if (body.containsKey("completed")) values.put("completed", completed);
        if (body.containsKey("due_at")) values.put("due_at", dueAt);
        if (body.containsKey("place_name")) values.put("place_name", place);
        if (body.containsKey("latitude")) values.put("latitude", latitude);
        if (body.containsKey("longitude")) values.put("longitude", longitude);
        if (!values.isEmpty()) repository.update(todoId, userId, values);
        // Attachment-only PATCH requests must not be swallowed by the early
        // return that used to exist for an empty scalar update. A key present
        // with null keeps the current set; [] clears it.
        if (body.containsKey("attachment_ids")) {
            attachments.bindToTodo(userId, todoId, integerList(body.get("attachment_ids")));
        }
        if (values.isEmpty() && !body.containsKey("attachment_ids")) return withAttachments(userId, old);
        return withAttachments(userId, repository.find(todoId, userId, false));
    }

    @Transactional
    public Map<String, Boolean> delete(long userId, long todoId) {
        repository.find(todoId, userId, true);
        attachments.queueForTodo(userId, todoId);
        int deleted = repository.delete(todoId, userId);
        if (deleted == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Todo not found");
        return Map.of("deleted", true);
    }

    private TodoResponse withAttachments(long userId, TodoResponse todo) {
        return todo.withAttachments(attachments.viewsForTodo(userId, todo.id()));
    }

    private static List<Integer> integerList(Object value) {
        if (value == null) return null;
        if (!(value instanceof List<?> list)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "attachment_ids must be an array");
        }
        List<Integer> ids = new ArrayList<>(list.size());
        for (Object item : list) {
            if (!(item instanceof Number number) || number.doubleValue() != number.intValue()) {
                throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "附件 ID 无效");
            }
            ids.add(number.intValue());
        }
        return ids;
    }

    private static void validate(String title, OffsetDateTime dueAt, String place, Double latitude, Double longitude) {
        if (title == null || title.length() < 1 || title.length() > 300) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "title must contain 1 to 300 characters");
        }
        if (dueAt != null && dueAt.getOffset() == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "时间必须包含时区");
        }
        if (place != null && (place.isBlank() || place.length() > 200)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "地点名称不能为空");
        }
        if (place == null ? latitude != null || longitude != null : latitude == null || longitude == null) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "地点需同时包含名称和坐标");
        }
        if (latitude != null && (!Double.isFinite(latitude) || latitude < -90 || latitude > 90)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "latitude invalid");
        }
        if (longitude != null && (!Double.isFinite(longitude) || longitude < -180 || longitude > 180)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "longitude invalid");
        }
    }

    private static Double nullableDouble(Object value) {
        if (value == null) return null;
        if (!(value instanceof Number number)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Coordinates must be numbers");
        }
        return number.doubleValue();
    }
    private static String stringValue(Object value, String field) {
        if (!(value instanceof String string)) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, field + " must be a string");
        return string;
    }
    private static String nullableString(Object value, String field) { return value == null ? null : stringValue(value, field); }
    private static boolean booleanValue(Object value, String field) {
        if (!(value instanceof Boolean bool)) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, field + " must be a boolean");
        return bool;
    }
    private static OffsetDateTime dateValue(Object value, String field) {
        if (value == null) return null;
        if (!(value instanceof String string)) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, field + " must be an ISO-8601 string");
        try { return OffsetDateTime.parse(string); }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "时间必须包含时区"); }
    }

}
