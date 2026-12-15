package com.chronocloud.chronoflow.admin.mapper;

import com.chronocloud.chronoflow.admin.repository.AdminRepository.LoginRow;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AdminMapper {
    @Select("SELECT id,username,password_hash,role,tenant_id,disabled FROM admin_accounts WHERE username=#{username}")
    List<LoginRow> loginRows(@Param("username") String username);
    @Select("SELECT id,code,name,disabled,is_legacy FROM tenants WHERE id=#{id}")
    List<TenantRow> tenantForLogin(@Param("id") long id);
    @Select("SELECT id,code,name FROM tenants WHERE id=#{id}")
    List<TenantProfile> tenantForProfile(@Param("id") long id);
    @Select("SELECT id,username,role,tenant_id,disabled FROM admin_accounts ORDER BY id LIMIT #{limit} OFFSET #{offset}")
    List<AdminRow> admins(@Param("limit") int limit, @Param("offset") long offset);
    @Select("SELECT COUNT(*) FROM admin_accounts")
    int adminCount();
    @Select("SELECT id,phone,disabled,created_at FROM users ORDER BY id DESC LIMIT #{limit} OFFSET #{offset}")
    List<UserRow> users(@Param("limit") int limit, @Param("offset") long offset);
    @Select("SELECT COUNT(*) FROM users")
    int userCount();
    @Select("SELECT disabled FROM users WHERE id=#{id} FOR UPDATE")
    List<Boolean> lockUserStatus(@Param("id") long id);
    @Update("UPDATE users SET disabled=#{disabled} WHERE id=#{id}")
    void changeUserStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    @Select("SELECT COUNT(*) FROM verification_sends WHERE subject_key=#{subject} AND sent_at>=now()-interval '15 minutes'")
    int subjectAttempts(@Param("subject") String subject);
    @Select("SELECT COUNT(*) FROM verification_sends WHERE ip_key=#{ip} AND sent_at>=now()-interval '15 minutes'")
    int ipAttempts(@Param("ip") String ip);
    @Insert("INSERT INTO verification_sends(subject_key,ip_key,sent_at) VALUES (#{subject},#{ip},now())")
    void recordAttempt(@Param("subject") String subject, @Param("ip") String ip);
    @Select("SELECT pg_advisory_xact_lock(#{key})")
    String advisoryLock(@Param("key") long key);
    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,reason,created_at) VALUES (#{id},#{kind},#{tenantId,jdbcType=BIGINT},'admin.login','admin',#{targetId},'failure','login failed',now())")
    void auditFailure(@Param("id") long id, @Param("kind") String kind, @Param("tenantId") Long tenantId, @Param("targetId") String targetId);
    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,tenant_id,action,target_type,target_id,result,reason,detail,created_at) VALUES (#{actorId},#{actorKind},#{tenantId,jdbcType=BIGINT},#{action},#{targetType},#{targetId},'success',#{reason,jdbcType=VARCHAR},CAST(#{detail,jdbcType=VARCHAR} AS json),now())")
    void audit(@Param("actorId") long actorId, @Param("actorKind") String actorKind, @Param("tenantId") Long tenantId,
               @Param("action") String action, @Param("targetType") String targetType, @Param("targetId") String targetId,
               @Param("reason") String reason, @Param("detail") String detail);
    record TenantRow(long id, String code, String name, boolean disabled, boolean legacy) {}
    record TenantProfile(long id, String code, String name) {}
    record AdminRow(long id, String username, String role, Long tenantId, boolean disabled) {}
    record UserRow(long id, String phone, boolean disabled, OffsetDateTime createdAt) {}
}
