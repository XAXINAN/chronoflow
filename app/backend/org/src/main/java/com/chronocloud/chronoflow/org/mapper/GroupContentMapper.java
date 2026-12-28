package com.chronocloud.chronoflow.org.mapper;

import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventExceptionEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventReadEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventReminderEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupTodoEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupTodoStateEntity;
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
public interface GroupContentMapper {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('group_events', 'id'))")
    long nextEventId();

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('group_todos', 'id'))")
    long nextTodoId();

    @Insert("""
        INSERT INTO group_events(id,group_id,publisher_id,title,start_at,end_at,recurrence,
                                 default_reminder_minutes,audience_mode,protected_payload,created_at,updated_at)
        VALUES (#{id},#{groupId},#{publisherId,jdbcType=BIGINT},'',#{startAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
                #{endAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},CAST(#{recurrence,jdbcType=VARCHAR} AS jsonb),
                #{defaultReminderMinutes,jdbcType=INTEGER},#{audienceMode},#{protectedPayload},now(),now())
        """)
    int insertEvent(GroupEventEntity event);

    @Update("""
        UPDATE group_events SET protected_payload=#{protectedPayload},
            start_at=#{startAt,jdbcType=TIMESTAMP_WITH_TIMEZONE}, end_at=#{endAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
            recurrence=CAST(#{recurrence,jdbcType=VARCHAR} AS jsonb),
            default_reminder_minutes=#{defaultReminderMinutes,jdbcType=INTEGER},
            audience_mode=#{audienceMode}, updated_at=now()
        WHERE id=#{id}
        """)
    int updateEvent(GroupEventEntity event);

    @Select("SELECT * FROM group_events WHERE id=#{id}")
    GroupEventEntity findEvent(@Param("id") long id);

    @Select("SELECT * FROM group_events WHERE id=#{id} FOR UPDATE")
    GroupEventEntity lockEvent(@Param("id") long id);

    @Delete("DELETE FROM group_events WHERE id=#{id}")
    int deleteEvent(@Param("id") long id);

    @Select("SELECT id FROM group_events WHERE group_id=#{groupId} ORDER BY id")
    List<Long> listEventIdsByGroup(@Param("groupId") long groupId);

    @Select("""
        <script>
        SELECT ge.* FROM group_events ge
        JOIN group_members gm ON gm.group_id=ge.group_id AND gm.user_id=#{userId} AND gm.status='active'
        WHERE 1=1
        <if test="groupId != null"> AND ge.group_id=#{groupId}</if>
          AND (gm.role IN ('owner','admin') OR ge.publisher_id=#{userId} OR ge.audience_mode='all' OR EXISTS (
              SELECT 1 FROM group_event_audience ga
              WHERE ga.group_event_id=ge.id AND ga.user_id=#{userId}
          ))
        ORDER BY COALESCE(ge.start_at, ge.end_at) ASC, ge.id ASC
        LIMIT #{limit} OFFSET #{offset}
        </script>
        """)
    List<GroupEventEntity> listVisibleEvents(@Param("userId") long userId,
                                             @Param("groupId") Long groupId,
                                             @Param("limit") int limit, @Param("offset") int offset);

    @Select("""
        <script>
        SELECT ge.* FROM group_events ge
        JOIN group_members gm ON gm.group_id=ge.group_id AND gm.user_id=#{userId} AND gm.status='active'
        WHERE 1=1
        <if test="groupId != null"> AND ge.group_id=#{groupId}</if>
          AND (gm.role IN ('owner','admin') OR ge.publisher_id=#{userId} OR ge.audience_mode='all' OR EXISTS (
              SELECT 1 FROM group_event_audience ga
              WHERE ga.group_event_id=ge.id AND ga.user_id=#{userId}
          ))
        ORDER BY COALESCE(ge.start_at, ge.end_at) ASC, ge.id ASC
        </script>
        """)
    List<GroupEventEntity> listVisibleEventsForFeed(@Param("userId") long userId,
                                                    @Param("groupId") Long groupId);

    @Select("""
        <script>
        SELECT count(*) FROM group_events ge
        JOIN group_members gm ON gm.group_id=ge.group_id AND gm.user_id=#{userId} AND gm.status='active'
        WHERE 1=1
        <if test="groupId != null"> AND ge.group_id=#{groupId}</if>
          AND (gm.role IN ('owner','admin') OR ge.publisher_id=#{userId} OR ge.audience_mode='all' OR EXISTS (
              SELECT 1 FROM group_event_audience ga
              WHERE ga.group_event_id=ge.id AND ga.user_id=#{userId}
          ))
        </script>
        """)
    long countVisibleEvents(@Param("userId") long userId, @Param("groupId") Long groupId);

    @Insert("""
        <script>
        INSERT INTO group_event_audience(group_event_id,user_id) VALUES
        <foreach collection="userIds" item="userId" separator=",">(#{eventId},#{userId})</foreach>
        ON CONFLICT DO NOTHING
        </script>
        """)
    int addEventAudience(@Param("eventId") long eventId, @Param("userIds") List<Long> userIds);

    @Delete("DELETE FROM group_event_audience WHERE group_event_id=#{eventId}")
    int clearEventAudience(@Param("eventId") long eventId);

    @Select("SELECT user_id FROM group_event_audience WHERE group_event_id=#{eventId} ORDER BY user_id")
    List<Long> listEventAudience(@Param("eventId") long eventId);

    @Select("""
        <script>
        SELECT group_event_id, user_id FROM group_event_audience WHERE group_event_id IN
        <foreach collection="eventIds" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY group_event_id, user_id
        </script>
        """)
    List<EventAudienceRow> listEventAudienceForEvents(@Param("eventIds") List<Long> eventIds);

    @Select("SELECT * FROM group_event_exceptions WHERE group_event_id=#{eventId} AND occurrence_date=#{date}")
    GroupEventExceptionEntity findEventException(@Param("eventId") long eventId,
                                                 @Param("date") LocalDate date);

    @Select("SELECT * FROM group_event_exceptions WHERE group_event_id=#{eventId} ORDER BY occurrence_date")
    List<GroupEventExceptionEntity> listEventExceptions(@Param("eventId") long eventId);

    @Insert("""
        INSERT INTO group_event_exceptions(group_event_id,occurrence_date,cancelled,start_at,end_at,protected_payload,
                                           attachments_overridden,updated_at)
        VALUES (#{groupEventId},#{occurrenceDate},#{cancelled},#{startAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
                #{endAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},#{protectedPayload,jdbcType=VARCHAR},
                COALESCE(#{attachmentsOverridden},false),now())
        ON CONFLICT (group_event_id,occurrence_date) DO UPDATE SET
            cancelled=EXCLUDED.cancelled,
            start_at=EXCLUDED.start_at,
            end_at=EXCLUDED.end_at,
            protected_payload=EXCLUDED.protected_payload,
            attachments_overridden=EXCLUDED.attachments_overridden,
            updated_at=now()
        """)
    int upsertEventException(GroupEventExceptionEntity exception);

    @Delete("DELETE FROM group_event_exceptions WHERE group_event_id=#{eventId} AND occurrence_date=#{date}")
    int deleteEventException(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_exceptions WHERE group_event_id=#{eventId} AND occurrence_date>=#{date}")
    int deleteEventExceptionsFrom(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_exceptions WHERE group_event_id=#{eventId}")
    int clearEventExceptions(@Param("eventId") long eventId);

    @Select("""
        SELECT * FROM group_event_reads
        WHERE group_event_id=#{eventId} AND occurrence_date=#{date} AND user_id=#{userId}
          AND invalidated_at IS NULL AND read_at IS NOT NULL
        ORDER BY id DESC LIMIT 1
        """)
    GroupEventReadEntity findCurrentRead(@Param("eventId") long eventId,
                                         @Param("date") LocalDate date,
                                         @Param("userId") long userId);

    @Insert("""
        INSERT INTO group_event_reads(group_event_id,occurrence_date,user_id,read_at,created_at)
        VALUES (#{eventId},#{date},#{userId},now(),now())
        ON CONFLICT DO NOTHING
        """)
    int insertRead(@Param("eventId") long eventId, @Param("date") LocalDate date,
                   @Param("userId") long userId);

    @Update("UPDATE group_event_reads SET invalidated_at=now() WHERE group_event_id=#{eventId} AND invalidated_at IS NULL")
    int invalidateAllReads(@Param("eventId") long eventId);

    @Update("""
        UPDATE group_event_reads SET invalidated_at=now()
        WHERE group_event_id=#{eventId} AND occurrence_date=#{date} AND invalidated_at IS NULL
        """)
    int invalidateOccurrenceReads(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Update("""
        UPDATE group_event_reads SET invalidated_at=now()
        WHERE group_event_id=#{eventId} AND occurrence_date>=#{date} AND invalidated_at IS NULL
        """)
    int invalidateReadsFrom(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Update("""
        <script>
        UPDATE group_event_reads SET invalidated_at=now()
        WHERE group_event_id=#{eventId} AND invalidated_at IS NULL AND user_id IN
        <foreach collection="userIds" item="userId" open="(" separator="," close=")">#{userId}</foreach>
        </script>
        """)
    int invalidateReadsForUsers(@Param("eventId") long eventId, @Param("userIds") List<Long> userIds);

    @Select("""
        SELECT * FROM group_event_reads
        WHERE group_event_id=#{eventId} AND occurrence_date=#{date}
        ORDER BY user_id, id
        """)
    List<GroupEventReadEntity> listReadHistory(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Select("""
        SELECT user_id, reminded_at FROM group_event_nudges
        WHERE group_event_id=#{eventId} AND occurrence_date=#{date}
        ORDER BY user_id
        """)
    List<EventNudgeRow> listEventNudges(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Insert("""
        INSERT INTO group_event_nudges(group_event_id,occurrence_date,user_id,reminded_at)
        VALUES (#{eventId},#{date},#{userId},now())
        ON CONFLICT (group_event_id,occurrence_date,user_id) DO UPDATE SET reminded_at=now()
        """)
    int upsertEventNudge(@Param("eventId") long eventId, @Param("date") LocalDate date,
                         @Param("userId") long userId);

    @Delete("DELETE FROM group_event_nudges WHERE group_event_id=#{eventId} AND occurrence_date=#{date}")
    int deleteEventNudges(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_nudges WHERE group_event_id=#{eventId} AND occurrence_date>=#{date}")
    int deleteEventNudgesFrom(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_nudges WHERE group_event_id=#{eventId}")
    int clearEventNudges(@Param("eventId") long eventId);

    @Select("SELECT * FROM group_event_reminders WHERE group_event_id=#{eventId} AND occurrence_date=#{date} AND user_id=#{userId}")
    GroupEventReminderEntity findReminder(@Param("eventId") long eventId, @Param("date") LocalDate date,
                                          @Param("userId") long userId);

    @Select("SELECT * FROM group_event_reminders WHERE group_event_id=#{eventId} AND user_id=#{userId} ORDER BY occurrence_date")
    List<GroupEventReminderEntity> listRemindersForUser(@Param("eventId") long eventId,
                                                        @Param("userId") long userId);

    @Insert("""
        INSERT INTO group_event_reminders(group_event_id,occurrence_date,user_id,reminder_minutes,enabled,updated_at)
        VALUES (#{eventId},#{date},#{userId},#{minutes,jdbcType=INTEGER},#{enabled},now())
        ON CONFLICT (group_event_id,occurrence_date,user_id) DO UPDATE SET
            reminder_minutes=EXCLUDED.reminder_minutes,
            enabled=EXCLUDED.enabled,
            updated_at=now()
        """)
    int upsertReminder(@Param("eventId") long eventId, @Param("date") LocalDate date,
                       @Param("userId") long userId, @Param("minutes") Integer minutes,
                       @Param("enabled") boolean enabled);

    @Delete("DELETE FROM group_event_reminders WHERE group_event_id=#{eventId} AND occurrence_date=#{date}")
    int deleteReminder(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_reminders WHERE group_event_id=#{eventId} AND occurrence_date>=#{date}")
    int deleteRemindersFrom(@Param("eventId") long eventId, @Param("date") LocalDate date);

    @Delete("DELETE FROM group_event_reminders WHERE group_event_id=#{eventId}")
    int clearEventReminders(@Param("eventId") long eventId);

    @Insert("""
        INSERT INTO group_todos(id,group_id,publisher_id,title,due_at,audience_mode,protected_payload,created_at,updated_at)
        VALUES (#{id},#{groupId},#{publisherId,jdbcType=BIGINT},'',#{dueAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
                #{audienceMode},#{protectedPayload},now(),now())
        """)
    int insertTodo(GroupTodoEntity todo);

    @Update("""
        UPDATE group_todos SET protected_payload=#{protectedPayload}, due_at=#{dueAt,jdbcType=TIMESTAMP_WITH_TIMEZONE},
            audience_mode=#{audienceMode}, updated_at=now()
        WHERE id=#{id}
        """)
    int updateTodo(GroupTodoEntity todo);

    @Select("SELECT * FROM group_todos WHERE id=#{id}")
    GroupTodoEntity findTodo(@Param("id") long id);

    @Select("SELECT * FROM group_todos WHERE id=#{id} FOR UPDATE")
    GroupTodoEntity lockTodo(@Param("id") long id);

    @Delete("DELETE FROM group_todos WHERE id=#{id}")
    int deleteTodo(@Param("id") long id);

    @Select("SELECT id FROM group_todos WHERE group_id=#{groupId} ORDER BY id")
    List<Long> listTodoIdsByGroup(@Param("groupId") long groupId);

    @Select("""
        <script>
        SELECT gt.* FROM group_todos gt
        JOIN group_members gm ON gm.group_id=gt.group_id AND gm.user_id=#{userId} AND gm.status='active'
        WHERE 1=1
        <if test="groupId != null"> AND gt.group_id=#{groupId}</if>
          AND (gm.role IN ('owner','admin') OR gt.publisher_id=#{userId} OR gt.audience_mode='all' OR EXISTS (
              SELECT 1 FROM group_todo_audience ta
              WHERE ta.group_todo_id=gt.id AND ta.user_id=#{userId}
          ))
        ORDER BY (gt.due_at IS NULL) ASC, gt.due_at ASC, gt.id DESC
        LIMIT #{limit} OFFSET #{offset}
        </script>
        """)
    List<GroupTodoEntity> listVisibleTodos(@Param("userId") long userId,
                                           @Param("groupId") Long groupId,
                                           @Param("limit") int limit, @Param("offset") int offset);

    @Select("""
        <script>
        SELECT count(*) FROM group_todos gt
        JOIN group_members gm ON gm.group_id=gt.group_id AND gm.user_id=#{userId} AND gm.status='active'
        WHERE 1=1
        <if test="groupId != null"> AND gt.group_id=#{groupId}</if>
          AND (gm.role IN ('owner','admin') OR gt.publisher_id=#{userId} OR gt.audience_mode='all' OR EXISTS (
              SELECT 1 FROM group_todo_audience ta
              WHERE ta.group_todo_id=gt.id AND ta.user_id=#{userId}
          ))
        </script>
        """)
    long countVisibleTodos(@Param("userId") long userId, @Param("groupId") Long groupId);

    @Insert("""
        <script>
        INSERT INTO group_todo_audience(group_todo_id,user_id) VALUES
        <foreach collection="userIds" item="userId" separator=",">(#{todoId},#{userId})</foreach>
        ON CONFLICT DO NOTHING
        </script>
        """)
    int addTodoAudience(@Param("todoId") long todoId, @Param("userIds") List<Long> userIds);

    @Delete("DELETE FROM group_todo_audience WHERE group_todo_id=#{todoId}")
    int clearTodoAudience(@Param("todoId") long todoId);

    @Select("SELECT user_id FROM group_todo_audience WHERE group_todo_id=#{todoId} ORDER BY user_id")
    List<Long> listTodoAudience(@Param("todoId") long todoId);

    @Select("""
        <script>
        SELECT group_todo_id, user_id FROM group_todo_audience WHERE group_todo_id IN
        <foreach collection="todoIds" item="id" open="(" separator="," close=")">#{id}</foreach>
        ORDER BY group_todo_id, user_id
        </script>
        """)
    List<TodoAudienceRow> listTodoAudienceForTodos(@Param("todoIds") List<Long> todoIds);

    @Select("SELECT * FROM group_todo_member_states WHERE group_todo_id=#{todoId} AND user_id=#{userId}")
    GroupTodoStateEntity findTodoState(@Param("todoId") long todoId, @Param("userId") long userId);

    @Select("SELECT * FROM group_todo_member_states WHERE group_todo_id=#{todoId} ORDER BY user_id")
    List<GroupTodoStateEntity> listTodoStates(@Param("todoId") long todoId);

    @Insert("""
        INSERT INTO group_todo_member_states(group_todo_id,user_id,read_at,completed,completed_at,updated_at)
        VALUES (#{todoId},#{userId},now(),false,NULL,now())
        ON CONFLICT (group_todo_id,user_id) DO UPDATE SET
            read_at=COALESCE(group_todo_member_states.read_at, now()), updated_at=now()
        """)
    int markTodoRead(@Param("todoId") long todoId, @Param("userId") long userId);

    @Insert("""
        INSERT INTO group_todo_member_states(group_todo_id,user_id,completed,completed_at,updated_at)
        VALUES (#{todoId},#{userId},#{completed},CASE WHEN #{completed} THEN now() ELSE NULL END,now())
        ON CONFLICT (group_todo_id,user_id) DO UPDATE SET
            completed=EXCLUDED.completed,
            completed_at=CASE WHEN EXCLUDED.completed THEN now() ELSE NULL END,
            completed_reminded_at=CASE WHEN EXCLUDED.completed THEN group_todo_member_states.completed_reminded_at ELSE NULL END,
            updated_at=now()
        """)
    int setTodoCompleted(@Param("todoId") long todoId, @Param("userId") long userId,
                         @Param("completed") boolean completed);

    @Insert("""
        INSERT INTO group_todo_member_states(group_todo_id,user_id,feedback_payload,feedback_at,updated_at)
        VALUES (#{todoId},#{userId},#{payload,jdbcType=VARCHAR},CASE WHEN #{payload,jdbcType=VARCHAR} IS NULL THEN NULL ELSE now() END,now())
        ON CONFLICT (group_todo_id,user_id) DO UPDATE SET
            feedback_payload=EXCLUDED.feedback_payload,
            feedback_at=CASE WHEN EXCLUDED.feedback_payload IS NULL THEN NULL ELSE now() END,
            updated_at=now()
        """)
    int setTodoFeedback(@Param("todoId") long todoId, @Param("userId") long userId,
                        @Param("payload") String payload);

    @Insert("""
        INSERT INTO group_todo_member_states(group_todo_id,user_id,completed,completed_at,return_reason_payload,returned_at,updated_at)
        VALUES (#{todoId},#{userId},false,NULL,#{payload},now(),now())
        ON CONFLICT (group_todo_id,user_id) DO UPDATE SET
            completed=false,
            completed_at=NULL,
            completed_reminded_at=NULL,
            return_reason_payload=EXCLUDED.return_reason_payload,
            returned_at=now(),
            updated_at=now()
        """)
    int returnTodo(@Param("todoId") long todoId, @Param("userId") long userId,
                   @Param("payload") String payload);

    @Update("""
        UPDATE group_todo_member_states
        SET read_at=NULL, read_reminded_at=NULL, updated_at=now()
        WHERE group_todo_id=#{todoId} AND (read_at IS NOT NULL OR read_reminded_at IS NOT NULL)
        """)
    int resetTodoReads(@Param("todoId") long todoId);

    @Update("""
        <script>
        UPDATE group_todo_member_states SET read_at=NULL, read_reminded_at=NULL, updated_at=now()
        WHERE group_todo_id=#{todoId} AND user_id IN
        <foreach collection="userIds" item="userId" open="(" separator="," close=")">#{userId}</foreach>
        AND (read_at IS NOT NULL OR read_reminded_at IS NOT NULL)
        </script>
        """)
    int resetTodoReadsForUsers(@Param("todoId") long todoId, @Param("userIds") List<Long> userIds);

    @Update("""
        UPDATE group_todo_member_states
        SET completed=false, completed_at=NULL, completed_reminded_at=NULL, updated_at=now()
        WHERE group_todo_id=#{todoId} AND (completed=true OR completed_reminded_at IS NOT NULL)
        """)
    int resetTodoCompletion(@Param("todoId") long todoId);

    @Update("""
        <script>
        UPDATE group_todo_member_states
        SET completed=false, completed_at=NULL, completed_reminded_at=NULL, updated_at=now()
        WHERE group_todo_id=#{todoId} AND user_id IN
        <foreach collection="userIds" item="userId" open="(" separator="," close=")">#{userId}</foreach>
        AND (completed=true OR completed_reminded_at IS NOT NULL)
        </script>
        """)
    int resetTodoCompletionForUsers(@Param("todoId") long todoId, @Param("userIds") List<Long> userIds);

    @Insert("""
        INSERT INTO group_todo_member_states(group_todo_id,user_id,read_reminded_at,updated_at)
        VALUES (#{todoId},#{userId},now(),now())
        ON CONFLICT (group_todo_id,user_id) DO UPDATE SET
            read_reminded_at=now(), updated_at=now()
        """)
    int upsertTodoReadReminder(@Param("todoId") long todoId, @Param("userId") long userId);

    @Insert("""
        INSERT INTO group_todo_member_states(group_todo_id,user_id,completed_reminded_at,updated_at)
        VALUES (#{todoId},#{userId},now(),now())
        ON CONFLICT (group_todo_id,user_id) DO UPDATE SET
            completed_reminded_at=now(), updated_at=now()
        """)
    int upsertTodoCompletionReminder(@Param("todoId") long todoId, @Param("userId") long userId);

    record EventAudienceRow(long groupEventId, long userId) {}
    record TodoAudienceRow(long groupTodoId, long userId) {}
    record EventNudgeRow(long userId, OffsetDateTime remindedAt) {}
}
