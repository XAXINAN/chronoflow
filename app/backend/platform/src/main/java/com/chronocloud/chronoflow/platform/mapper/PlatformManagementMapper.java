package com.chronocloud.chronoflow.platform.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface PlatformManagementMapper {
    @Select("SELECT id,username,role,disabled FROM admin_accounts ORDER BY id LIMIT #{limit} OFFSET #{offset}")
    List<Admin> adminPage(@Param("limit") int limit, @Param("offset") long offset);
    @Select("SELECT COUNT(*) FROM admin_accounts") int adminCount();
    @Options(flushCache = Options.FlushCachePolicy.TRUE, useCache = false)
    @Select(value="INSERT INTO admin_accounts(username,password_hash,role,disabled) VALUES (#{username},#{hash},'super_admin',false) RETURNING id", affectData=true)
    long createPlatformAdmin(@Param("username") String username, @Param("hash") String hash);
    @Select("SELECT id FROM admin_accounts WHERE role='super_admin' ORDER BY id FOR UPDATE") List<Long> lockPlatformAdmins();
    @Select("SELECT username,role,disabled FROM admin_accounts WHERE id=#{id} FOR UPDATE") List<LockedAdmin> lockAdmin(@Param("id") long id);
    @Select("SELECT COUNT(*) FROM admin_accounts WHERE role='super_admin' AND disabled=false AND id<>#{id}") int otherActiveAdmins(@Param("id") long id);
    @Update("UPDATE admin_accounts SET disabled=#{disabled} WHERE id=#{id}") void changeAdminStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    String AUDIT_FILTER = "<where>"
            + "<if test='action != null and action != &quot;&quot;'>AND action=#{action}</if>"
            + "<if test='targetType != null and targetType != &quot;&quot;'>AND target_type=#{targetType}</if>"
            + "<if test='targetId != null and targetId != &quot;&quot;'>AND target_id=#{targetId}</if>"
            + "</where>";
    @Select("<script>SELECT COUNT(*) FROM audit_logs " + AUDIT_FILTER + "</script>")
    int auditCount(@Param("action") String action, @Param("targetType") String targetType, @Param("targetId") String targetId);
    @Select("<script>SELECT id,created_at,actor_admin_id,actor_kind,action,target_type,target_id,result,reason,detail::text FROM audit_logs " + AUDIT_FILTER + " ORDER BY id DESC LIMIT #{limit} OFFSET #{offset}</script>")
    List<Audit> audits(@Param("action") String action, @Param("targetType") String targetType, @Param("targetId") String targetId, @Param("limit") int limit, @Param("offset") long offset);
    record Admin(long id,String username,String role,boolean disabled) {}
    record LockedAdmin(String username,String role,boolean disabled) {}
    record Audit(long id,OffsetDateTime createdAt,Long actorAdminId,String actorKind,String action,String targetType,String targetId,String result,String reason,String detail) {}
}
