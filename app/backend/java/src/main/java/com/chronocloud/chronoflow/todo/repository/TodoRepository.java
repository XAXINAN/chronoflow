package com.chronocloud.chronoflow.todo.repository;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.chronocloud.chronoflow.todo.mapper.TodoMapper;
import com.chronocloud.chronoflow.todo.model.TodoEntity;
import com.chronocloud.chronoflow.todo.model.TodoRequest;
import com.chronocloud.chronoflow.todo.model.TodoResponse;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class TodoRepository {
    private final TodoMapper mapper;

    public TodoRepository(TodoMapper mapper) { this.mapper = mapper; }

    public List<TodoResponse> list(long userId) {
        return mapper.selectList(new QueryWrapper<TodoEntity>()
                .eq("user_id", userId).orderByAsc("completed").orderByDesc("created_at"))
                .stream().map(TodoEntity::response).toList();
    }

    public long create(long userId, TodoRequest body) {
        return mapper.create(userId, body.title(), body.completed(), body.due_at(),
                body.place_name(), body.latitude(), body.longitude());
    }

    public TodoResponse find(long id, long userId, boolean forUpdate) {
        var query = new QueryWrapper<TodoEntity>().eq("id", id).eq("user_id", userId);
        if (forUpdate) query.last("FOR UPDATE");
        TodoEntity todo = mapper.selectOne(query);
        if (todo == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Todo not found");
        return todo.response();
    }

    public void update(long id, long userId, Map<String, Object> values) {
        var update = new UpdateWrapper<TodoEntity>().eq("id", id).eq("user_id", userId);
        values.forEach(update::set);
        mapper.update(null, update);
    }

    public int delete(long id, long userId) {
        return mapper.delete(new QueryWrapper<TodoEntity>().eq("id", id).eq("user_id", userId));
    }
}
