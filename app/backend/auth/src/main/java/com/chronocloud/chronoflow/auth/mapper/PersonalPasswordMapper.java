package com.chronocloud.chronoflow.auth.mapper;
import java.time.OffsetDateTime;
import org.apache.ibatis.annotations.*;
@Mapper
public interface PersonalPasswordMapper {
    @Select("SELECT phone FROM users WHERE id=#{user} AND NOT disabled FOR UPDATE") String lockPhone(@Param("user") long user);
    @Select("SELECT password_hash FROM user_login_passwords WHERE user_id=#{user}") String passwordHash(@Param("user") long user);
    @Select("SELECT u.id,u.disabled,p.password_hash,p.failed_attempts,p.locked_until FROM users u LEFT JOIN user_login_passwords p ON p.user_id=u.id WHERE u.phone_index=#{phone} FOR UPDATE OF u")
    Login lookup(@Param("phone") String phone);
    @Insert("INSERT INTO user_login_passwords(user_id,password_hash,failed_attempts,locked_until,updated_at) VALUES(#{user},#{hash},0,NULL,now()) ON CONFLICT(user_id) DO UPDATE SET password_hash=excluded.password_hash,failed_attempts=0,locked_until=NULL,updated_at=now()")
    void save(@Param("user") long user,@Param("hash") String hash);
    @Update("UPDATE user_login_passwords SET failed_attempts=#{failures},locked_until=#{until,jdbcType=TIMESTAMP_WITH_TIMEZONE},updated_at=now() WHERE user_id=#{user}")
    void failures(@Param("user") long user,@Param("failures") int failures,@Param("until") OffsetDateTime until);
    @Select("SELECT pg_advisory_xact_lock(#{key})") String advisoryLock(@Param("key") long key);
    @Select("SELECT count(*) FROM personal_password_attempts WHERE subject_hash=#{key} AND created_at>now()-interval '15 minutes'") int subjectAttempts(@Param("key") String key);
    @Select("SELECT count(*) FROM personal_password_attempts WHERE ip_hash=#{key} AND created_at>now()-interval '15 minutes'") int ipAttempts(@Param("key") String key);
    @Insert("INSERT INTO personal_password_attempts(subject_hash,ip_hash) VALUES(#{subject},#{ip})") void attempt(@Param("subject") String subject,@Param("ip") String ip);
    record Login(long id,boolean disabled,String passwordHash,Integer failedAttempts,OffsetDateTime lockedUntil) {}
}
