package com.chronocloud.chronoflow.auth.mapper;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface AuthenticationMapper {
    @Select("SELECT disabled FROM users WHERE id=#{id}")
    Boolean userDisabled(@Param("id") long id);
    @Select("SELECT count(*) FROM revoked_user_tokens WHERE token_hash=#{hash} AND expires_at>now()")
    int revokedCount(@Param("hash") String hash);
    @Select("SELECT id,tenant_id,role,username FROM admin_accounts WHERE id=#{id}")
    AdminPrincipal admin(@Param("id") long id);
    @Select("SELECT disabled FROM admin_accounts WHERE id=#{id}")
    Boolean adminDisabled(@Param("id") long id);
    @Select("SELECT disabled,is_legacy FROM tenants WHERE id=#{id}")
    TenantStatus tenant(@Param("id") long id);
    record TenantStatus(boolean disabled, boolean legacy) {}
}
