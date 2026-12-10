package com.chronocloud.chronoflow.auth.mapper;

import com.chronocloud.chronoflow.auth.security.AdminPrincipal;
import java.time.OffsetDateTime;
import java.util.List;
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
    /**
     * Highest account-level token version. Version markers are stored in the
     * existing revocation ledger as {@code uv:<userId>:<version>} rows so the
     * auth filters can invalidate every previously issued token (disable,
     * phone change, password change) without a schema change; Python reads the
     * same table when it adds the same check.
     */
    @Select("SELECT COALESCE(MAX(split_part(token_hash, ':', 3)::bigint), 0) FROM revoked_user_tokens "
            + "WHERE token_hash LIKE CONCAT('uv:', CAST(#{id} AS text), ':%')")
    long userTokenVersion(@Param("id") long id);
    @Insert("INSERT INTO revoked_user_tokens(token_hash,expires_at) VALUES "
            + "(CONCAT('uv:', CAST(#{id} AS text), ':', CAST(#{version} AS text)), #{expiry}) "
            + "ON CONFLICT (token_hash) DO NOTHING")
    void addTokenVersion(@Param("id") long id, @Param("version") long version,
                         @Param("expiry") OffsetDateTime expiry);
    /** Administrator accounts bound to a tenant, used when the tenant is disabled. */
    @Select("SELECT id FROM admin_accounts WHERE tenant_id=#{tenantId} ORDER BY id")
    List<Long> adminIdsForTenant(@Param("tenantId") long tenantId);
    @Select("SELECT pg_advisory_xact_lock(#{key})")
    String advisoryLock(@Param("key") long key);
    /** Highest administrator token version, stored as {@code av:<adminId>:<version>}. */
    @Select("SELECT COALESCE(MAX(split_part(token_hash, ':', 3)::bigint), 0) FROM revoked_user_tokens "
            + "WHERE token_hash LIKE CONCAT('av:', CAST(#{id} AS text), ':%')")
    long adminTokenVersion(@Param("id") long id);
    @Insert("INSERT INTO revoked_user_tokens(token_hash,expires_at) VALUES "
            + "(CONCAT('av:', CAST(#{id} AS text), ':', CAST(#{version} AS text)), #{expiry}) "
            + "ON CONFLICT (token_hash) DO NOTHING")
    void addAdminTokenVersion(@Param("id") long id, @Param("version") long version,
                              @Param("expiry") OffsetDateTime expiry);
    @Select("SELECT id,tenant_id,role,username FROM admin_accounts WHERE id=#{id}")
    AdminPrincipal admin(@Param("id") long id);
    @Select("SELECT disabled FROM admin_accounts WHERE id=#{id}")
    Boolean adminDisabled(@Param("id") long id);
    @Select("SELECT disabled,is_legacy FROM tenants WHERE id=#{id}")
    TenantStatus tenant(@Param("id") long id);
    record TenantStatus(boolean disabled, boolean legacy) {}
}
