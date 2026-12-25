package com.chronocloud.chronoflow.auth.mapper;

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
public interface AuthMapper {
    @Select("SELECT phone FROM users WHERE id=#{userId}")
    String phone(@Param("userId") long userId);
    @Select("SELECT count(*) FROM users WHERE phone_index=#{phone}")
    int phoneCount(@Param("phone") String phone);
    @Select("SELECT count(*) FROM users WHERE phone_index=#{phone} AND id<>#{userId}")
    int otherPhoneCount(@Param("phone") String phone, @Param("userId") long userId);
    @Update("UPDATE users SET phone=#{phone},phone_index=#{index} WHERE id=#{userId}")
    void changePhone(@Param("userId") long userId, @Param("phone") String phone, @Param("index") String index);
    @Select("SELECT count(*) FROM email_bindings WHERE email_index=#{email}")
    int emailCount(@Param("email") String email);
    @Select("SELECT user_id FROM email_bindings WHERE email_index=#{email} FOR UPDATE")
    List<Long> lockEmail(@Param("email") String email);
    @Delete("DELETE FROM email_bindings WHERE user_id=#{userId}")
    void removeEmail(@Param("userId") long userId);
    @Insert("INSERT INTO email_bindings(user_id,email,email_index,verified_at) VALUES (#{userId},#{email},#{index},#{now})")
    void addEmail(@Param("userId") long userId, @Param("email") String email, @Param("index") String index, @Param("now") OffsetDateTime now);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("INSERT INTO chronoflow_number_claims(number_key,reserved_until) VALUES (CAST(#{number} AS text) COLLATE \"C\",NULL) "
            + "ON CONFLICT (number_key) DO UPDATE SET reserved_until=NULL WHERE chronoflow_number_claims.reserved_until <= now() RETURNING 1")
    Integer claimNumber(@Param("number") String number);
    @Delete("DELETE FROM chronoflow_number_claims WHERE number_key=CAST(#{number} AS text) COLLATE \"C\" AND reserved_until IS NULL")
    void releaseUnassignedNumber(@Param("number") String number);
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select("SELECT nextval(pg_get_serial_sequence('users', 'id'))")
    long nextUserId();
    @Insert("INSERT INTO users(id,phone,phone_index,chronoflow_number,disabled,age_confirmed_at,legal_policy_version,legal_policy_accepted_at,created_at) VALUES (#{id},#{phone},#{index},#{number},false,#{now},#{policy},#{now},#{now}) ON CONFLICT DO NOTHING")
    int createUserIfMissing(@Param("id") long id, @Param("phone") String phone, @Param("index") String index, @Param("number") String number, @Param("policy") String policy, @Param("now") OffsetDateTime now);
    @Select("SELECT id, phone, disabled FROM users WHERE phone_index=#{phone}")
    UserRow findByPhone(@Param("phone") String phone);
    @Delete("DELETE FROM user_phone_fragments WHERE user_id=#{userId}")
    void deletePhoneFragments(@Param("userId") long userId);
    @Insert("<script>INSERT INTO user_phone_fragments(user_id,fragment_index) VALUES <foreach collection='fragments' item='fragment' separator=','>(#{userId},#{fragment})</foreach></script>")
    void addPhoneFragments(@Param("userId") long userId, @Param("fragments") java.util.Set<String> fragments);
    @Update("UPDATE users SET age_confirmed_at=#{now}, legal_policy_version=#{policy}, legal_policy_accepted_at=#{now} WHERE id=#{userId}")
    void updateConsent(@Param("userId") long userId, @Param("policy") String policy, @Param("now") OffsetDateTime now);
    /** Updates consent only when the accepted instant is strictly newer than the stored one. */
    @Update("UPDATE users SET legal_policy_version=#{policy}, legal_policy_accepted_at=#{accepted}, age_confirmed_at=#{accepted} "
            + "WHERE id=#{userId} AND (legal_policy_accepted_at IS NULL OR legal_policy_accepted_at < #{accepted})")
    int updateConsentIfNewer(@Param("userId") long userId, @Param("policy") String policy,
                             @Param("accepted") OffsetDateTime accepted);
    @Delete("DELETE FROM revoked_user_tokens WHERE expires_at < now()")
    void deleteExpiredTokens();
    @Insert("INSERT INTO revoked_user_tokens(token_hash,expires_at) VALUES (#{hash},#{expiry}) ON CONFLICT (token_hash) DO NOTHING")
    void revokeToken(@Param("hash") String hash, @Param("expiry") OffsetDateTime expiry);
    record UserRow(long id, String phone, boolean disabled) {}
}
