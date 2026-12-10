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
public interface AvatarCleanupMapper {
    @Insert("INSERT INTO avatar_object_cleanups(object_key,attempts,next_attempt_at,created_at) SELECT object_key,0,now(),now() FROM avatar_upload_intents WHERE completed_at IS NULL AND expires_at < now() - interval '1 hour' ON CONFLICT (object_key) DO NOTHING")
    void queueExpired();
    @Delete("DELETE FROM avatar_upload_intents WHERE expires_at < now() - interval '1 hour'")
    void deleteExpired();
    @Select("SELECT id,object_key,attempts FROM avatar_object_cleanups WHERE next_attempt_at<=now() ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED")
    List<Task> lockDue();
    @Delete("DELETE FROM avatar_object_cleanups WHERE id=#{id}")
    void delete(@Param("id") long id);
    @Update("UPDATE avatar_object_cleanups SET attempts=#{attempts},next_attempt_at=#{next} WHERE id=#{id}")
    void retry(@Param("id") long id, @Param("attempts") int attempts, @Param("next") OffsetDateTime next);
    record Task(long id, String key, int attempts) {}
}
