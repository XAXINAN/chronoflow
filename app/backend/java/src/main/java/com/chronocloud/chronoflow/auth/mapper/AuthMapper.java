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
public interface AuthMapper {
    @Select("SELECT phone FROM users WHERE id=#{userId}")
    String phone(@Param("userId") long userId);
    @Select("SELECT count(*) FROM users WHERE phone=#{phone}")
    int phoneCount(@Param("phone") String phone);
    @Select("SELECT count(*) FROM users WHERE phone=#{phone} AND id<>#{userId}")
    int otherPhoneCount(@Param("phone") String phone, @Param("userId") long userId);
    @Update("UPDATE users SET phone=#{phone} WHERE id=#{userId}")
    void changePhone(@Param("userId") long userId, @Param("phone") String phone);
    @Select("SELECT count(*) FROM email_bindings WHERE email=#{email}")
    int emailCount(@Param("email") String email);
    @Select("SELECT user_id FROM email_bindings WHERE email=#{email} FOR UPDATE")
    List<Long> lockEmail(@Param("email") String email);
    @Delete("DELETE FROM email_bindings WHERE user_id=#{userId}")
    void removeEmail(@Param("userId") long userId);
    @Insert("INSERT INTO email_bindings(user_id,email,verified_at) VALUES (#{userId},#{email},#{now})")
    void addEmail(@Param("userId") long userId, @Param("email") String email, @Param("now") OffsetDateTime now);
    @Insert("INSERT INTO users(phone, disabled, age_confirmed_at, legal_policy_version, legal_policy_accepted_at, created_at) VALUES (#{phone}, false, #{now}, #{policy}, #{now}, #{now}) ON CONFLICT (phone) DO NOTHING")
    void createUserIfMissing(@Param("phone") String phone, @Param("policy") String policy, @Param("now") OffsetDateTime now);
    @Select("SELECT id, phone, disabled FROM users WHERE phone=#{phone}")
    UserRow findByPhone(@Param("phone") String phone);
    @Update("UPDATE users SET age_confirmed_at=#{now}, legal_policy_version=#{policy}, legal_policy_accepted_at=#{now} WHERE id=#{userId}")
    void updateConsent(@Param("userId") long userId, @Param("policy") String policy, @Param("now") OffsetDateTime now);
    /** Updates consent only when the accepted instant is not older than the stored one. */
    @Update("UPDATE users SET legal_policy_version=#{policy}, legal_policy_accepted_at=#{accepted}, age_confirmed_at=#{accepted} "
            + "WHERE id=#{userId} AND (legal_policy_accepted_at IS NULL OR legal_policy_accepted_at <= #{accepted})")
    int updateConsentIfNewer(@Param("userId") long userId, @Param("policy") String policy,
                             @Param("accepted") OffsetDateTime accepted);
    // Account token-version markers (uv:/av: rows) must never be purged: they
    // are the monotonic source of the current version and outlive every token
    // they can invalidate.
    @Delete("DELETE FROM revoked_user_tokens WHERE expires_at < now() AND token_hash NOT LIKE 'uv:%' AND token_hash NOT LIKE 'av:%'")
    void deleteExpiredTokens();
    @Insert("INSERT INTO revoked_user_tokens(token_hash,expires_at) VALUES (#{hash},#{expiry}) ON CONFLICT (token_hash) DO NOTHING")
    void revokeToken(@Param("hash") String hash, @Param("expiry") OffsetDateTime expiry);
    record UserRow(long id, String phone, boolean disabled) {}
}
