package com.chronocloud.chronoflow.event.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.chronocloud.chronoflow.event.model.EventEntity;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface EventMapper extends BaseMapper<EventEntity> {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('events', 'id'))")
    long nextId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = """
        INSERT INTO events(id,user_id,title,start_at,end_at,recurrence,reminder_minutes,skipped_dates,protected_payload,created_at,updated_at)
        VALUES (#{id},#{userId},'',#{startAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},#{endAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
                CAST(#{recurrence,jdbcType=VARCHAR} AS jsonb),#{reminderMinutes,jdbcType=INTEGER},'[]'::jsonb,
                #{protectedPayload},now(),now()) RETURNING id
        """, affectData = true)
    long create(EventEntity event);

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Update("""
        UPDATE events SET protected_payload=#{protectedPayload}, start_at=#{startAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
            end_at=#{endAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
            recurrence=CAST(#{recurrence,jdbcType=VARCHAR} AS jsonb),
            skipped_dates=CAST(#{skippedDates,jdbcType=VARCHAR} AS jsonb),
            reminder_minutes=#{reminderMinutes,jdbcType=INTEGER}, updated_at=now()
        WHERE id=#{id} AND user_id=#{userId}
        """)
    int updateEvent(@Param("userId") long userId, @Param("id") long id,
                    @Param("protectedPayload") String protectedPayload,
                    @Param("startAt") OffsetDateTime startAt,
                    @Param("endAt") OffsetDateTime endAt,
                    @Param("recurrence") String recurrence,
                    @Param("skippedDates") String skippedDates,
                    @Param("reminderMinutes") Integer reminderMinutes);

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Update("""
        UPDATE events SET skipped_dates=CAST(#{skippedDates,jdbcType=VARCHAR} AS jsonb), updated_at=now()
        WHERE id=#{id} AND user_id=#{userId}
        """)
    int updateSkippedDates(@Param("userId") long userId, @Param("id") long id,
                           @Param("skippedDates") String skippedDates);

    @Select("""
        <script>
        SELECT * FROM events WHERE user_id=#{userId}
        <if test="start != null"> AND COALESCE(start_at, end_at) &gt;= #{start}</if>
        <if test="end != null"> AND COALESCE(start_at, end_at) &lt; #{end}</if>
        ORDER BY COALESCE(start_at, end_at) ASC, id ASC
        LIMIT #{limit} OFFSET #{offset}
        </script>
        """)
    List<EventEntity> page(@Param("userId") long userId, @Param("start") OffsetDateTime start,
                           @Param("end") OffsetDateTime end, @Param("limit") int limit,
                           @Param("offset") int offset);

    @Select("""
        <script>
        SELECT * FROM events WHERE user_id=#{userId} AND id IN
        <foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY id
        </script>
        """)
    List<EventEntity> findByIds(@Param("userId") long userId, @Param("ids") List<Long> ids);

    @Select("""
        <script>
        SELECT count(*) FROM events WHERE user_id=#{userId}
        <if test="start != null"> AND COALESCE(start_at, end_at) &gt;= #{start}</if>
        <if test="end != null"> AND COALESCE(start_at, end_at) &lt; #{end}</if>
        </script>
        """)
    long count(@Param("userId") long userId, @Param("start") OffsetDateTime start, @Param("end") OffsetDateTime end);
}
