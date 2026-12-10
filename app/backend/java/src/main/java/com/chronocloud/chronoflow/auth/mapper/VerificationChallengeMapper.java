package com.chronocloud.chronoflow.auth.mapper;

import java.time.Instant;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface VerificationChallengeMapper {
    @Select("SELECT pg_advisory_xact_lock(#{key})")
    String advisoryLock(@Param("key") long key);
    @Delete("DELETE FROM verification_sends WHERE sent_at < now() - interval '1 hour'")
    void deleteOldSends();
    @Select("SELECT max(sent_at) FROM verification_sends WHERE subject_key=#{subject}")
    Instant latestSend(@Param("subject") String subject);
    @Select("SELECT count(*) FROM verification_sends WHERE ip_key=#{ip}")
    int sendCount(@Param("ip") String ip);
    @Delete("DELETE FROM verification_challenges WHERE subject_key=#{key}")
    void deleteChallenge(@Param("key") String key);
    @Insert("INSERT INTO verification_challenges(subject_key,code_hash,expires_at,attempts) VALUES (#{key},#{hash},#{expiry},0)")
    void createChallenge(@Param("key") String key, @Param("hash") String hash, @Param("expiry") Instant expiry);
    @Insert("INSERT INTO verification_sends(subject_key,ip_key,sent_at) VALUES (#{subject},#{ip},now())")
    void recordSend(@Param("subject") String subject, @Param("ip") String ip);
    /**
     * Moves the reservation row to a failure key so the subject cooldown is
     * released while the attempt keeps counting toward the per-IP budget until
     * it ages out.
     */
    @Update("UPDATE verification_sends SET subject_key=#{failed} WHERE subject_key=#{key}")
    void markSendFailed(@Param("key") String key, @Param("failed") String failed);
    @Select("SELECT code_hash,expires_at,attempts FROM verification_challenges WHERE subject_key=#{key} FOR UPDATE")
    List<Challenge> lockChallenge(@Param("key") String key);
    @Update("UPDATE verification_challenges SET attempts=attempts+1 WHERE subject_key=#{key}")
    void incrementAttempts(@Param("key") String key);
    record Challenge(String hash, java.time.Instant expiresAt, int attempts) {}
}
