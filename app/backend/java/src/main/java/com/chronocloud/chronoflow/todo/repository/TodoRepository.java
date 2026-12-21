package com.chronocloud.chronoflow.todo.repository;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.security.SensitiveRecordCodec;
import com.chronocloud.chronoflow.todo.mapper.TodoMapper;
import com.chronocloud.chronoflow.todo.model.TodoData;
import com.chronocloud.chronoflow.todo.model.TodoEntity;
import com.chronocloud.chronoflow.todo.model.TodoPatch;
import com.chronocloud.chronoflow.todo.model.TodoRequest;
import java.util.List;
import org.springframework.stereotype.Repository;

@Repository
public class TodoRepository {
    private final TodoMapper mapper;
    private final SensitiveRecordCodec privateData;

    public TodoRepository(TodoMapper mapper, SensitiveRecordCodec privateData) {
        this.mapper = mapper;
        this.privateData = privateData;
    }

    public List<TodoData> list(long userId, int limit, int offset) {
        return mapper.page(userId, limit, offset).stream().map(this::output).toList();
    }

    public long count(long userId) { return mapper.count(userId); }

    public long create(long userId, TodoRequest body) {
        long id = mapper.nextId();
        String payload = privateData.encryptTodo(userId, Long.toString(id), new SensitiveRecordCodec.TodoValues(
                body.title(), body.place_name(), body.latitude(), body.longitude()));
        return mapper.create(id, userId, body.completed(), body.due_at(), payload);
    }

    public TodoData find(long id, long userId, boolean forUpdate) {
        var query = new QueryWrapper<TodoEntity>().eq("id", id).eq("user_id", userId);
        if (forUpdate) query.last("FOR UPDATE");
        TodoEntity todo = mapper.selectOne(query);
        if (todo == null) throw ApiException.notFound("Todo not found");
        return output(todo);
    }

    public void update(long id, long userId, TodoPatch patch) {
        var query = new QueryWrapper<TodoEntity>().eq("id", id).eq("user_id", userId);
        TodoEntity current = mapper.selectOne(query);
        if (current == null) throw ApiException.notFound("Todo not found");
        var update = new UpdateWrapper<TodoEntity>().eq("id", id).eq("user_id", userId);
        var old = privateData.decryptTodo(userId, Long.toString(id), current.protectedPayload);
        boolean protectedChanged = patch.has(TodoPatch.Field.TITLE) || patch.has(TodoPatch.Field.PLACE_NAME)
                || patch.has(TodoPatch.Field.LATITUDE) || patch.has(TodoPatch.Field.LONGITUDE);
        if (protectedChanged) {
            var data = new SensitiveRecordCodec.TodoValues(
                    patch.has(TodoPatch.Field.TITLE) ? patch.title() : old.title(),
                    patch.has(TodoPatch.Field.PLACE_NAME) ? patch.place_name() : old.placeName(),
                    patch.has(TodoPatch.Field.LATITUDE) ? patch.latitude() : old.latitude(),
                    patch.has(TodoPatch.Field.LONGITUDE) ? patch.longitude() : old.longitude());
            update.set("protected_payload", privateData.encryptTodo(userId, Long.toString(id), data));
        }
        if (patch.has(TodoPatch.Field.COMPLETED)) update.set("completed", patch.completed());
        if (patch.has(TodoPatch.Field.DUE_AT)) update.set("due_at", patch.due_at());
        mapper.update(null, update);
    }

    private TodoData output(TodoEntity todo) {
        var data = privateData.decryptTodo(todo.userId, todo.id.toString(), todo.protectedPayload);
        return new TodoData(todo.id, todo.userId, data.title(), todo.completed, todo.dueAt,
                data.placeName(), data.latitude(), data.longitude());
    }

    public int delete(long id, long userId) {
        return mapper.delete(new QueryWrapper<TodoEntity>().eq("id", id).eq("user_id", userId));
    }
}
