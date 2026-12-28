package com.chronocloud.chronoflow.attachment.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AttachmentCleanupMapper {
    /** Staging objects whose upload authorization has expired. */
    @Insert("""
        INSERT INTO attachment_object_cleanups(object_key,attempts,next_attempt_at,created_at)
        SELECT object_key,0,GREATEST(expires_at,now()),now() FROM attachment_upload_intents
        WHERE completed_at IS NULL AND expires_at < #{cutoff}
        ORDER BY expires_at, id
        LIMIT #{batch}
        ON CONFLICT (object_key) DO UPDATE
        SET next_attempt_at=GREATEST(attachment_object_cleanups.next_attempt_at, EXCLUDED.next_attempt_at)
        """)
    void queueExpiredIntents(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);

    @Delete("""
        DELETE FROM attachment_upload_intents
        WHERE ctid IN (
            SELECT ctid FROM attachment_upload_intents
            WHERE completed_at IS NULL AND expires_at < #{cutoff}
            ORDER BY expires_at, id
            LIMIT #{batch}
        )
        """)
    void deleteExpiredIntents(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);

    @Delete("""
        DELETE FROM attachment_upload_intents
        WHERE ctid IN (
            SELECT ctid FROM attachment_upload_intents
            WHERE completed_at IS NOT NULL AND expires_at < #{cutoff}
            ORDER BY expires_at, id
            LIMIT #{batch}
        )
        """)
    void deleteCompletedIntents(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);

    /** Deletes unbound rows and returns their final object keys for cleanup. */
    @Select(value = """
        DELETE FROM attachments
        WHERE ctid IN (
            SELECT ctid FROM attachments
            WHERE event_id IS NULL AND todo_id IS NULL
              AND group_todo_id IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM group_event_attachments link WHERE link.attachment_id = attachments.id
              )
              AND created_at < #{cutoff}
            ORDER BY created_at, id
            LIMIT #{batch}
        )
        RETURNING object_key
        """, affectData = true)
    List<String> deleteOrphans(@Param("cutoff") OffsetDateTime cutoff, @Param("batch") int batch);

    @Insert("INSERT INTO attachment_object_cleanups(object_key,attempts,next_attempt_at,created_at) "
            + "VALUES (#{key},0,#{when},now()) "
            + "ON CONFLICT (object_key) DO UPDATE SET next_attempt_at=GREATEST(attachment_object_cleanups.next_attempt_at, EXCLUDED.next_attempt_at)")
    void queueCleanupAt(@Param("key") String key, @Param("when") OffsetDateTime when);

    @Delete("DELETE FROM attachment_object_cleanups WHERE object_key=#{key}")
    void dequeue(@Param("key") String key);

    @Select("SELECT EXISTS(SELECT 1 FROM attachments WHERE object_key=#{key})")
    boolean stillReferenced(@Param("key") String key);

    @Select(value = """
        WITH due AS (
            SELECT id FROM attachment_object_cleanups
            WHERE next_attempt_at <= now()
            ORDER BY next_attempt_at, id
            LIMIT #{batch}
            FOR UPDATE SKIP LOCKED
        )
        UPDATE attachment_object_cleanups task
        SET next_attempt_at = now() + (#{leaseSeconds} * interval '1 second')
        FROM due
        WHERE task.id = due.id
        RETURNING task.id, task.object_key, task.attempts
        """, affectData = true)
    List<Task> claimDue(@Param("leaseSeconds") int leaseSeconds, @Param("batch") int batch);

    @Delete("DELETE FROM attachment_object_cleanups WHERE id=#{id}")
    void delete(@Param("id") long id);

    @Update("UPDATE attachment_object_cleanups SET attempts=#{attempts},next_attempt_at=#{next} WHERE id=#{id}")
    void retry(@Param("id") long id, @Param("attempts") int attempts, @Param("next") OffsetDateTime next);

    record Task(long id, String key, int attempts) {}
}
