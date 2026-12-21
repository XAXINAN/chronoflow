package com.chronocloud.chronoflow.auth.mapper;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface AuthenticationMapper {
    @Select("SELECT disabled FROM users WHERE id=#{id}")
    Boolean userDisabled(@Param("id") long id);
    @Select("SELECT count(*) FROM revoked_user_tokens WHERE token_hash=#{hash} AND expires_at>now()")
    int revokedCount(@Param("hash") String hash);
    @Select("SELECT COALESCE((SELECT version FROM user_token_versions WHERE user_id=#{id}), 0)")
    long userTokenVersion(@Param("id") long id);
    @Insert("INSERT INTO user_token_versions(user_id,version,updated_at) VALUES (#{id},#{version},now()) "
            + "ON CONFLICT (user_id) DO UPDATE SET version=GREATEST(user_token_versions.version, EXCLUDED.version), "
            + "updated_at=now()")
    void addTokenVersion(@Param("id") long id, @Param("version") long version);
    @Select("SELECT pg_advisory_xact_lock(#{key})")
    String advisoryLock(@Param("key") long key);
    @Select("SELECT COALESCE((SELECT version FROM admin_token_versions WHERE admin_id=#{id}), 0)")
    long adminTokenVersion(@Param("id") long id);
    @Insert("INSERT INTO admin_token_versions(admin_id,version,updated_at) VALUES (#{id},#{version},now()) "
            + "ON CONFLICT (admin_id) DO UPDATE SET version=GREATEST(admin_token_versions.version, EXCLUDED.version), "
            + "updated_at=now()")
    void addAdminTokenVersion(@Param("id") long id, @Param("version") long version);
    @Select("SELECT id,role,username FROM admin_accounts WHERE id=#{id}")
    AdminPrincipal admin(@Param("id") long id);
    @Select("SELECT disabled FROM admin_accounts WHERE id=#{id}")
    Boolean adminDisabled(@Param("id") long id);
}
