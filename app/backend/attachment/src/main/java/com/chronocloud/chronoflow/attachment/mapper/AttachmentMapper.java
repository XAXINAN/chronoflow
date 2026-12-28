package com.chronocloud.chronoflow.attachment.mapper;

import com.chronocloud.chronoflow.attachment.model.AttachmentEntity;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AttachmentMapper {
    @Insert("INSERT INTO attachment_upload_intents(id,user_id,object_key,file_name,content_type,expected_size,expires_at) "
            + "VALUES (#{id},#{user},#{key},#{fileName},#{contentType},#{size},#{expiry})")
    void createIntent(@Param("id") String id, @Param("user") long user, @Param("key") String key,
            @Param("fileName") String fileName, @Param("contentType") String contentType,
            @Param("size") int size, @Param("expiry") OffsetDateTime expiry);

    @Select("SELECT id,object_key,file_name,content_type,expected_size,expires_at,completed_at "
            + "FROM attachment_upload_intents WHERE id=#{id} AND user_id=#{user} AND completed_at IS NULL")
    List<Intent> findIntent(@Param("id") String id, @Param("user") long user);

    @Select("SELECT id,object_key,file_name,content_type,expected_size,expires_at,completed_at "
            + "FROM attachment_upload_intents WHERE id=#{id} AND user_id=#{user} AND completed_at IS NULL FOR UPDATE")
    List<Intent> lockIntent(@Param("id") String id, @Param("user") long user);

    @Select("SELECT count(*) FROM attachment_upload_intents "
            + "WHERE id=#{id} AND user_id=#{user} AND completed_at IS NOT NULL")
    int completedIntentCount(@Param("id") String id, @Param("user") long user);

    @Select("SELECT count(*) FROM attachment_upload_intents "
            + "WHERE user_id=#{user} AND completed_at IS NULL AND expires_at > now()")
    int activeIntentCount(@Param("user") long user);

    @Update("UPDATE attachment_upload_intents SET completed_at=now() WHERE id=#{id}")
    void completeIntent(@Param("id") String id);

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = """
        INSERT INTO attachments(user_id,event_id,todo_id,upload_id,object_key,file_name,content_type,size_bytes,created_at)
        VALUES (#{user},NULL,NULL,#{uploadId},#{key},#{fileName},#{contentType},#{size},now()) RETURNING id
        """, affectData = true)
    long create(@Param("user") long user, @Param("uploadId") String uploadId, @Param("key") String key,
            @Param("fileName") String fileName, @Param("contentType") String contentType, @Param("size") int size);

    @Select("SELECT * FROM attachments WHERE user_id=#{user} AND upload_id=#{uploadId}")
    AttachmentEntity findByUpload(@Param("user") long user, @Param("uploadId") String uploadId);

    @Select("SELECT * FROM attachments WHERE id=#{id} AND user_id=#{user}")
    AttachmentEntity find(@Param("id") long id, @Param("user") long user);

    /** Used by the token-authorized preview endpoint, which has no bearer user. */
    @Select("SELECT * FROM attachments WHERE id=#{id}")
    AttachmentEntity findById(@Param("id") long id);

    @Select("SELECT * FROM attachments WHERE id=#{id} AND user_id=#{user} FOR UPDATE")
    AttachmentEntity lock(@Param("id") long id, @Param("user") long user);

    @Select("""
        <script>
        SELECT * FROM attachments WHERE user_id=#{user} AND id IN
        <foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY id FOR UPDATE
        </script>
        """)
    List<AttachmentEntity> lockAll(@Param("user") long user, @Param("ids") List<Long> ids);

    @Select("SELECT * FROM attachments WHERE user_id=#{user} AND event_id=#{eventId} ORDER BY id")
    List<AttachmentEntity> forEvent(@Param("user") long user, @Param("eventId") long eventId);

    @Select("SELECT * FROM attachments WHERE user_id=#{user} AND todo_id=#{todoId} ORDER BY id")
    List<AttachmentEntity> forTodo(@Param("user") long user, @Param("todoId") long todoId);

    @Select("""
        SELECT a.* FROM attachments a
        JOIN group_event_attachments l ON l.attachment_id=a.id
        WHERE l.group_event_id=#{eventId} AND l.occurrence_date=#{date}
        ORDER BY l.position, a.id
        """)
    List<AttachmentEntity> forGroupEventOccurrence(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Select("""
        SELECT a.* FROM attachments a
        JOIN group_event_attachments l ON l.attachment_id=a.id
        WHERE l.group_event_id=#{eventId} AND l.occurrence_date IS NULL
        ORDER BY l.position, a.id
        """)
    List<AttachmentEntity> forGroupEventSeries(@Param("eventId") long eventId);

    @Select("""
        <script>
        SELECT a.*, l.group_event_id, l.occurrence_date FROM attachments a
        JOIN group_event_attachments l ON l.attachment_id=a.id
        WHERE l.group_event_id IN
        <foreach collection="eventIds" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY l.group_event_id, l.occurrence_date NULLS FIRST, l.position, a.id
        </script>
        """)
    List<AttachmentEntity> forGroupEventLinks(@Param("eventIds") List<Long> eventIds);

    @Select("SELECT * FROM attachments WHERE group_todo_id=#{todoId} ORDER BY id")
    List<AttachmentEntity> forGroupTodo(@Param("todoId") long todoId);

    @Select("""
        <script>
        SELECT * FROM attachments WHERE user_id=#{user} AND event_id IN
        <foreach collection="eventIds" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY event_id, id
        </script>
        """)
    List<AttachmentEntity> forEvents(@Param("user") long user, @Param("eventIds") List<Long> eventIds);

    @Select("""
        <script>
        SELECT * FROM attachments WHERE user_id=#{user} AND todo_id IN
        <foreach collection="todoIds" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY todo_id, id
        </script>
        """)
    List<AttachmentEntity> forTodos(@Param("user") long user, @Param("todoIds") List<Long> todoIds);

    @Select("""
        <script>
        SELECT * FROM attachments WHERE group_todo_id IN
        <foreach collection="todoIds" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY group_todo_id, id
        </script>
        """)
    List<AttachmentEntity> forGroupTodos(@Param("todoIds") List<Long> todoIds);

    @Select("""
        <script>
        SELECT * FROM attachments WHERE id IN
        <foreach collection="ids" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY id FOR UPDATE
        </script>
        """)
    List<AttachmentEntity> lockAllByIds(@Param("ids") List<Long> ids);

    @Update("UPDATE attachments SET event_id=#{eventId} WHERE id=#{id} AND user_id=#{user} AND event_id IS NULL")
    int bindEvent(@Param("id") long id, @Param("user") long user, @Param("eventId") long eventId);

    @Update("UPDATE attachments SET todo_id=#{todoId} WHERE id=#{id} AND user_id=#{user} AND todo_id IS NULL")
    int bindTodo(@Param("id") long id, @Param("user") long user, @Param("todoId") long todoId);

    @Update("""
        UPDATE attachments SET group_todo_id=#{todoId}
        WHERE id=#{id} AND event_id IS NULL AND todo_id IS NULL
          AND group_todo_id IS NULL
        """)
    int bindGroupTodo(@Param("id") long id, @Param("todoId") long todoId);

    @Insert("""
        INSERT INTO group_event_attachments(group_event_id,occurrence_date,attachment_id,position)
        VALUES (#{eventId},#{date,jdbcType=DATE},#{attachmentId},#{position})
        ON CONFLICT DO NOTHING
        """)
    int linkGroupEvent(@Param("eventId") long eventId, @Param("date") LocalDate date,
                       @Param("attachmentId") long attachmentId, @Param("position") int position);

    @Delete("DELETE FROM group_event_attachments WHERE group_event_id=#{eventId}")
    int clearGroupEventLinks(@Param("eventId") long eventId);

    @Delete("DELETE FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date IS NULL")
    int clearGroupEventSeriesLinks(@Param("eventId") long eventId);

    @Delete("DELETE FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date IS NOT NULL")
    int clearGroupEventOccurrenceLinks(@Param("eventId") long eventId);

    @Delete("DELETE FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date=#{date}")
    int deleteGroupEventOccurrenceLinks(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date>=#{date}")
    int deleteGroupEventOccurrenceLinksFrom(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Select("SELECT attachment_id FROM group_event_attachments WHERE group_event_id=#{eventId} ORDER BY position, attachment_id")
    List<Long> attachmentIdsForGroupEvent(@Param("eventId") long eventId);

    @Select("SELECT attachment_id FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date IS NULL ORDER BY position, attachment_id")
    List<Long> attachmentIdsForGroupEventSeries(@Param("eventId") long eventId);

    @Select("SELECT attachment_id FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date=#{date} ORDER BY position, attachment_id")
    List<Long> attachmentIdsForGroupEventOccurrence(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Select("SELECT attachment_id FROM group_event_attachments WHERE group_event_id=#{eventId} AND occurrence_date>=#{date} ORDER BY position, attachment_id")
    List<Long> attachmentIdsForGroupEventOccurrencesFrom(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Select("SELECT group_event_id FROM group_event_attachments WHERE attachment_id=#{attachmentId}")
    List<Long> listGroupEventIdsForAttachment(@Param("attachmentId") long attachmentId);

    @Select("SELECT EXISTS(SELECT 1 FROM group_event_attachments WHERE attachment_id=#{attachmentId})")
    boolean hasGroupEventLinks(@Param("attachmentId") long attachmentId);

    @Select("""
        SELECT EXISTS(
            SELECT 1 FROM attachments a
            WHERE a.id=#{id} AND (
                a.group_todo_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM group_event_attachments l WHERE l.attachment_id=a.id)
            )
        )
        """)
    boolean isGroupAttachment(@Param("id") long id);

    @Select("""
        SELECT EXISTS(
            SELECT 1 FROM attachments a
            WHERE a.id=#{id} AND (
                a.event_id IS NOT NULL OR a.todo_id IS NOT NULL OR a.group_todo_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM group_event_attachments l WHERE l.attachment_id=a.id)
            )
        )
        """)
    boolean isAttachmentReferenced(@Param("id") long id);

    @Delete("DELETE FROM attachments WHERE id=#{id} AND user_id=#{user}")
    int delete(@Param("id") long id, @Param("user") long user);

    @Select("SELECT object_key FROM attachments WHERE user_id=#{user} AND event_id=#{eventId}")
    List<String> keysForEvent(@Param("user") long user, @Param("eventId") long eventId);

    @Select("SELECT object_key FROM attachments WHERE user_id=#{user} AND todo_id=#{todoId}")
    List<String> keysForTodo(@Param("user") long user, @Param("todoId") long todoId);

    @Select("""
        SELECT a.object_key FROM attachments a
        JOIN group_event_attachments l ON l.attachment_id=a.id
        WHERE l.group_event_id=#{eventId}
        """)
    List<String> keysForGroupEvent(@Param("eventId") long eventId);

    @Select("SELECT object_key FROM attachments WHERE group_todo_id=#{todoId}")
    List<String> keysForGroupTodo(@Param("todoId") long todoId);

    @Select("SELECT object_key FROM attachments WHERE user_id=#{user}")
    List<String> keysForUser(@Param("user") long user);

    @Select("SELECT object_key FROM attachment_upload_intents WHERE user_id=#{user} AND completed_at IS NULL")
    List<String> pendingIntentKeys(@Param("user") long user);

    @Delete("DELETE FROM attachments WHERE user_id=#{user}")
    void deleteForUser(@Param("user") long user);

    @Delete("DELETE FROM attachment_upload_intents WHERE user_id=#{user}")
    void deleteIntentsForUser(@Param("user") long user);

    record Intent(String id, String objectKey, String fileName, String contentType, int expectedSize,
            OffsetDateTime expires, OffsetDateTime completed) {}
}
