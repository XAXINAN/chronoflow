package com.chronocloud.chronoflow.auth.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AvatarMapper {
    @Insert("INSERT INTO avatar_upload_intents(id,user_id,object_key,expected_size,expires_at) VALUES (#{id},#{user},#{key},#{size},#{expiry})")
    void createIntent(@Param("id") String id, @Param("user") long user, @Param("key") String key,
                      @Param("size") int size, @Param("expiry") OffsetDateTime expiry);
    @Select("SELECT object_key,expected_size,expires_at,completed_at FROM avatar_upload_intents WHERE id=#{id} AND user_id=#{user} FOR UPDATE")
    List<Intent> lockIntent(@Param("id") String id, @Param("user") long user);
    @Select("SELECT object_key,expected_size,expires_at,completed_at FROM avatar_upload_intents WHERE id=#{id} AND user_id=#{user}")
    List<Intent> findIntent(@Param("id") String id, @Param("user") long user);
    @Select("SELECT avatar_key FROM users WHERE id=#{user} FOR UPDATE")
    String lockAvatar(@Param("user") long user);
    @Select("SELECT avatar_key FROM users WHERE id=#{user}")
    String avatar(@Param("user") long user);
    @Update("UPDATE users SET avatar_key=#{key,jdbcType=VARCHAR} WHERE id=#{user}")
    void setAvatar(@Param("user") long user, @Param("key") String key);
    @Update("UPDATE avatar_upload_intents SET completed_at=now() WHERE id=#{id}")
    void completeIntent(@Param("id") String id);
    /**
     * Queues the object for deletion no earlier than {@code when}. When a row
     * already exists the later deadline wins, so a deferred cleanup of a staging
     * key cannot be shortened by an earlier deletion request.
     */
    @Insert("INSERT INTO avatar_object_cleanups(object_key,attempts,next_attempt_at,created_at) VALUES (#{key},0,#{when},now()) "
            + "ON CONFLICT(object_key) DO UPDATE SET next_attempt_at=GREATEST(avatar_object_cleanups.next_attempt_at, EXCLUDED.next_attempt_at)")
    void queueCleanupAt(@Param("key") String key, @Param("when") OffsetDateTime when);
    /** Removes a compensation marker once the object is committed for use. */
    @Delete("DELETE FROM avatar_object_cleanups WHERE object_key=#{key}")
    void dequeueCleanup(@Param("key") String key);
    record Intent(String key, int size, java.time.OffsetDateTime expires, java.time.OffsetDateTime completed) {}
}
