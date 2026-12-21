package com.chronocloud.chronoflow.todo.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.chronocloud.chronoflow.todo.model.TodoEntity;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface TodoMapper extends BaseMapper<TodoEntity> {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('todos', 'id'))")
    long nextId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = """
        INSERT INTO todos(id, user_id, title, completed, due_at, protected_payload, created_at)
        VALUES (#{id}, #{userId}, '', #{completed}, #{dueAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
                #{protectedPayload}, now())
        RETURNING id
        """, affectData = true)
    long create(@Param("id") long id, @Param("userId") long userId, @Param("completed") boolean completed,
                @Param("dueAt") OffsetDateTime dueAt,
                @Param("protectedPayload") String protectedPayload);

    @Select("""
        SELECT * FROM todos WHERE user_id=#{userId}
        ORDER BY completed ASC, created_at DESC, id DESC
        LIMIT #{limit} OFFSET #{offset}
        """)
    List<TodoEntity> page(@Param("userId") long userId, @Param("limit") int limit,
                          @Param("offset") int offset);

    @Select("SELECT count(*) FROM todos WHERE user_id=#{userId}")
    long count(@Param("userId") long userId);
}
