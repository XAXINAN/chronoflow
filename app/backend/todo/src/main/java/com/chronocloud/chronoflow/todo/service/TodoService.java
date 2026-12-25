package com.chronocloud.chronoflow.todo.service;

import com.chronocloud.chronoflow.attachment.model.AttachmentView;
import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.todo.model.TodoData;
import com.chronocloud.chronoflow.todo.model.TodoPatch;
import com.chronocloud.chronoflow.todo.model.TodoRequest;
import com.chronocloud.chronoflow.todo.model.TodoResponse;
import com.chronocloud.chronoflow.todo.repository.TodoRepository;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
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
        List<TodoResponse> items = repository.list(userId, page.limit(), page.offset()).stream()
                .map(data -> response(data, List.of())).toList();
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
    public TodoResponse update(long userId, long todoId, TodoPatch patch) {
        TodoData old = repository.find(todoId, userId, true);
        String title = patch.has(TodoPatch.Field.TITLE) ? patch.title() : old.title();
        boolean completed = patch.has(TodoPatch.Field.COMPLETED) ? Boolean.TRUE.equals(patch.completed()) : old.completed();
        OffsetDateTime dueAt = patch.has(TodoPatch.Field.DUE_AT) ? patch.due_at() : old.due_at();
        String place = patch.has(TodoPatch.Field.PLACE_NAME) ? patch.place_name() : old.place_name();
        Double latitude = patch.has(TodoPatch.Field.LATITUDE) ? patch.latitude() : old.latitude();
        Double longitude = patch.has(TodoPatch.Field.LONGITUDE) ? patch.longitude() : old.longitude();
        validate(title, dueAt, place, latitude, longitude);
        boolean scalarChanged = patch.has(TodoPatch.Field.TITLE) || patch.has(TodoPatch.Field.COMPLETED)
                || patch.has(TodoPatch.Field.DUE_AT) || patch.has(TodoPatch.Field.PLACE_NAME)
                || patch.has(TodoPatch.Field.LATITUDE) || patch.has(TodoPatch.Field.LONGITUDE);
        TodoPatch changes = new TodoPatch(
                patch.has(TodoPatch.Field.TITLE) ? title : null,
                patch.has(TodoPatch.Field.COMPLETED) ? completed : null,
                patch.has(TodoPatch.Field.DUE_AT) ? dueAt : null,
                patch.has(TodoPatch.Field.PLACE_NAME) ? place : null,
                patch.has(TodoPatch.Field.LATITUDE) ? latitude : null,
                patch.has(TodoPatch.Field.LONGITUDE) ? longitude : null,
                patch.attachment_ids(), patch.present());
        if (scalarChanged) repository.update(todoId, userId, changes);
        if (patch.has(TodoPatch.Field.ATTACHMENT_IDS)) {
            attachments.bindToTodo(userId, todoId, patch.attachment_ids());
        }
        if (!scalarChanged && !patch.has(TodoPatch.Field.ATTACHMENT_IDS)) {
            return withAttachments(userId, old);
        }
        return withAttachments(userId, repository.find(todoId, userId, false));
    }

    @Transactional
    public DeleteResponse delete(long userId, long todoId) {
        repository.find(todoId, userId, true);
        attachments.queueForTodo(userId, todoId);
        int deleted = repository.delete(todoId, userId);
        if (deleted == 0) throw ApiException.notFound("Todo not found");
        return new DeleteResponse(true);
    }

    private TodoResponse withAttachments(long userId, TodoData todo) {
        return response(todo, attachments.viewsForTodo(userId, todo.id()));
    }

    private static TodoResponse response(TodoData data, List<AttachmentView> views) {
        return new TodoResponse(data.id(), data.user_id(), data.title(), data.completed(), data.due_at(),
                data.place_name(), data.latitude(), data.longitude(), views);
    }

    private static void validate(String title, OffsetDateTime dueAt, String place, Double latitude, Double longitude) {
        if (title == null || title.length() < 1 || title.length() > 300) {
            throw ApiException.unprocessable("title must contain 1 to 300 characters");
        }
        if (dueAt != null && dueAt.getOffset() == null) {
            throw ApiException.unprocessable("时间必须包含时区");
        }
        if (place != null && (place.isBlank() || place.length() > 200)) {
            throw ApiException.unprocessable("地点名称不能为空");
        }
        // Aligned with events: a place name may be provided alone; coordinates must
        // come as a pair and require a place name (TR-DOMAIN-04 / PRD 3.3).
        if ((latitude == null) != (longitude == null)) {
            throw ApiException.unprocessable("地点坐标需同时提供");
        }
        if (latitude != null && place == null) {
            throw ApiException.unprocessable("包含坐标时必须填写地点名称");
        }
        if (latitude != null && (!Double.isFinite(latitude) || latitude < -90 || latitude > 90)) {
            throw ApiException.unprocessable("latitude invalid");
        }
        if (longitude != null && (!Double.isFinite(longitude) || longitude < -180 || longitude > 180)) {
            throw ApiException.unprocessable("longitude invalid");
        }
    }
}
