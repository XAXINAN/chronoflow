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
    @Select(value = """
        INSERT INTO todos(user_id, title, completed, due_at, place_name, latitude, longitude, created_at)
        VALUES (#{userId}, #{title}, #{completed}, #{dueAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
                #{placeName,jdbcType=VARCHAR}, #{latitude,jdbcType=DOUBLE}, #{longitude,jdbcType=DOUBLE}, now())
        RETURNING id
        """, affectData = true)
    long create(@Param("userId") long userId, @Param("title") String title,
                @Param("completed") boolean completed, @Param("dueAt") OffsetDateTime dueAt,
                @Param("placeName") String placeName, @Param("latitude") Double latitude,
                @Param("longitude") Double longitude);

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
