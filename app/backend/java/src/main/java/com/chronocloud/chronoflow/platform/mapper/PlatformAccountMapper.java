package com.chronocloud.chronoflow.platform.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface PlatformAccountMapper {
    String FILTER = """
        <where>
          <if test="term != null and numericId != null"> AND (id=#{numericId} OR phone LIKE #{term}) </if>
          <if test="term != null and numericId == null"> AND phone LIKE #{term} </if>
          <if test="status == 'active'"> AND disabled=false </if>
          <if test="status == 'disabled'"> AND disabled=true </if>
        </where>
        """;
    @Select("<script>SELECT count(*) FROM users " + FILTER + "</script>")
    int count(@Param("term") String term, @Param("numericId") Long numericId, @Param("status") String status);
    @Select("<script>SELECT id,phone,nickname,disabled,created_at FROM users " + FILTER + " ORDER BY id DESC LIMIT #{size} OFFSET #{offset}</script>")
    List<UserRow> list(@Param("term") String term, @Param("numericId") Long numericId, @Param("status") String status, @Param("size") int size, @Param("offset") long offset);
    @Select("SELECT id,phone,nickname,disabled,created_at FROM users WHERE id=#{id}")
    UserRow find(@Param("id") long id);
    @Select("SELECT t.code,t.name,t.disabled FROM tenant_persons p JOIN tenants t ON t.id=p.tenant_id WHERE p.user_id=#{id} AND t.is_legacy=false ORDER BY p.id")
    List<TenantSummary> tenants(@Param("id") long id);
    @Select("SELECT t.id,t.code,t.name,t.disabled,p.name AS person_name,p.personnel_number FROM tenant_persons p JOIN tenants t ON t.id=p.tenant_id WHERE p.user_id=#{id} AND t.is_legacy=false ORDER BY p.id")
    List<TenantDetail> tenantDetails(@Param("id") long id);
    @Select("SELECT COALESCE((SELECT verified FROM real_name_verifications WHERE user_id=#{id}),false)")
    boolean verified(@Param("id") long id);
    @Select("SELECT id,actor_kind,action,target_type,target_id,result,reason,detail,created_at FROM audit_logs WHERE action='user.status_change' AND target_type='user' AND target_id=#{target} ORDER BY id DESC LIMIT 20")
    List<Audit> statusHistory(@Param("target") String target);
    @Select("SELECT disabled FROM users WHERE id=#{id} FOR UPDATE")
    Boolean lockStatus(@Param("id") long id);
    @Update("UPDATE users SET disabled=#{disabled} WHERE id=#{id}")
    void changeStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    @Insert("INSERT INTO audit_logs(actor_admin_id,actor_kind,action,target_type,target_id,result,reason,detail,created_at) VALUES (#{admin},'platform_admin','user.status_change','user',#{user},'success',#{reason,jdbcType=VARCHAR},CAST(#{detail,jdbcType=VARCHAR} AS json),#{now})")
    void recordStatusChange(@Param("admin") long admin, @Param("user") String user, @Param("reason") String reason, @Param("detail") String detail, @Param("now") OffsetDateTime now);
    record UserRow(long id, String phone, String nickname, boolean disabled, OffsetDateTime createdAt) {}
    record TenantSummary(String code, String name, boolean disabled) {}
    record TenantDetail(long id, String code, String name, boolean disabled, String personName, String personnelNumber) {}
    record Audit(long id, String actorKind, String action, String targetType, String targetId, String result, String reason, Object detail, OffsetDateTime createdAt) {}
}
