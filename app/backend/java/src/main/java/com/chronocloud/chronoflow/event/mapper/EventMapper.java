package com.chronocloud.chronoflow.event.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.chronocloud.chronoflow.event.model.EventEntity;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface EventMapper extends BaseMapper<EventEntity> {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = """
        INSERT INTO events(user_id,title,start_at,notes,place_name,address,latitude,longitude,recurrence,reminder_minutes,skipped_dates,created_at,updated_at)
        VALUES (#{userId},#{title},#{startAt},#{notes,jdbcType=VARCHAR},#{placeName,jdbcType=VARCHAR},#{address,jdbcType=VARCHAR},
                #{latitude,jdbcType=DOUBLE},#{longitude,jdbcType=DOUBLE},#{recurrence,jdbcType=VARCHAR},#{reminderMinutes,jdbcType=INTEGER},'[]',now(),now()) RETURNING id
        """, affectData = true)
    long create(EventEntity event);

    @Select("""
        <script>
        SELECT * FROM events WHERE user_id=#{userId}
        <if test="start != null"> AND start_at &gt;= #{start}</if>
        <if test="end != null"> AND start_at &lt; #{end}</if>
        ORDER BY start_at ASC, id ASC
        LIMIT #{limit} OFFSET #{offset}
        </script>
        """)
    List<EventEntity> page(@Param("userId") long userId, @Param("start") OffsetDateTime start,
                           @Param("end") OffsetDateTime end, @Param("limit") int limit,
                           @Param("offset") int offset);

    @Select("""
        <script>
        SELECT count(*) FROM events WHERE user_id=#{userId}
        <if test="start != null"> AND start_at &gt;= #{start}</if>
        <if test="end != null"> AND start_at &lt; #{end}</if>
        </script>
        """)
    long count(@Param("userId") long userId, @Param("start") OffsetDateTime start, @Param("end") OffsetDateTime end);
}
