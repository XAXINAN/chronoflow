package com.chronocloud.chronoflow.event.mapper;

import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface EventBatchMapper {
    @Insert("INSERT INTO event_batch_requests(user_id, request_id, payload_hash, event_ids) "
            + "VALUES (#{userId}, #{requestId}, #{payloadHash}, '[]'::jsonb) "
            + "ON CONFLICT (user_id, request_id) DO NOTHING")
    int insert(@Param("userId") long userId, @Param("requestId") String requestId,
               @Param("payloadHash") String payloadHash);

    @Select("SELECT payload_hash, event_ids::text AS event_ids FROM event_batch_requests "
            + "WHERE user_id = #{userId} AND request_id = #{requestId} FOR UPDATE")
    List<Row> lock(@Param("userId") long userId, @Param("requestId") String requestId);

    @Update("UPDATE event_batch_requests SET event_ids = CAST(#{eventIds} AS jsonb) "
            + "WHERE user_id = #{userId} AND request_id = #{requestId}")
    int updateEventIds(@Param("userId") long userId, @Param("requestId") String requestId,
                       @Param("eventIds") String eventIds);

    record Row(String payload_hash, String event_ids) {}
}
