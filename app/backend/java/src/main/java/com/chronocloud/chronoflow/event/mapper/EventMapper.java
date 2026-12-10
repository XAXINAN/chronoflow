package com.chronocloud.chronoflow.event.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.chronocloud.chronoflow.event.model.EventEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface EventMapper extends BaseMapper<EventEntity> {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = """
        INSERT INTO events(user_id,title,start_at,notes,place_name,address,latitude,longitude,recurrence,reminder_minutes,skipped_dates,created_at,updated_at)
        VALUES (#{userId},#{title},#{startAt},#{notes,jdbcType=VARCHAR},#{placeName},#{address,jdbcType=VARCHAR},
                #{latitude},#{longitude},#{recurrence,jdbcType=VARCHAR},#{reminderMinutes,jdbcType=INTEGER},'[]',now(),now()) RETURNING id
        """, affectData = true)
    long create(EventEntity event);
}
