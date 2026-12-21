package com.chronocloud.chronoflow.auth.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

/**
 * 短信发送事务外投递（outbox）。
 *
 * <p>业务事务只写 sms_outbox 行，提交成功后才由投递器发送短信；发送失败保留
 * pending 状态并按退避重试，超过上限后清理验证码与发送冷却记录，避免用户拿到
 * 无法使用的验证码或长期占用发送冷却。
 */
@Mapper
public interface SmsOutboxMapper {
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('sms_outbox', 'id'))")
    long nextId();
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = "INSERT INTO sms_outbox(id,kind,subject_key,phone,phone_protected,payload,status,attempts,next_attempt_at,created_at,updated_at) "
            + "VALUES (#{id},#{kind},#{subjectKey},#{phone},true,#{payload},'pending',0,now(),now(),now()) RETURNING id", affectData = true)
    long insert(@Param("id") long id, @Param("kind") String kind, @Param("subjectKey") String subjectKey,
            @Param("phone") String phone, @Param("payload") String payload);

    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value = "UPDATE sms_outbox SET status='sending',attempts=attempts+1,updated_at=now() "
            + "WHERE id=#{id} AND status='pending' AND next_attempt_at<=now() "
            + "RETURNING phone,payload,subject_key,attempts,phone_protected", affectData = true)
    List<Claimed> claim(@Param("id") long id);

    @Update("UPDATE sms_outbox SET status='sent',payload=NULL,last_error=NULL,sent_at=now(),updated_at=now() WHERE id=#{id}")
    void markSent(@Param("id") long id);

    @Update("UPDATE sms_outbox SET status='pending',next_attempt_at=#{next},last_error=#{error},updated_at=now() WHERE id=#{id}")
    void markPending(@Param("id") long id, @Param("next") OffsetDateTime next, @Param("error") String error);

    @Update("UPDATE sms_outbox SET status='failed',payload=NULL,last_error=#{error},updated_at=now() WHERE id=#{id}")
    void markFailed(@Param("id") long id, @Param("error") String error);

    @Delete("DELETE FROM verification_challenges WHERE subject_key=#{subjectKey}")
    void deleteChallenge(@Param("subjectKey") String subjectKey);

    @Delete("DELETE FROM verification_sends WHERE subject_key=#{subjectKey}")
    void deleteSends(@Param("subjectKey") String subjectKey);

    @Update("UPDATE sms_outbox SET status='pending',next_attempt_at=now(),updated_at=now() "
            + "WHERE status='sending' AND updated_at<now()-interval '5 minutes'")
    int requeueStale();

    @Select("SELECT id FROM sms_outbox WHERE status='pending' AND next_attempt_at<=now() ORDER BY id LIMIT #{limit}")
    List<Long> dueIds(@Param("limit") int limit);

    record Claimed(String phone, String payload, String subjectKey, int attempts, boolean phoneProtected) {}
}
