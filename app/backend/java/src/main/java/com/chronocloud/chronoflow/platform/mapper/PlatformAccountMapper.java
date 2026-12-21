package com.chronocloud.chronoflow.platform.mapper;

import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface PlatformAccountMapper {
    String FILTER = """
        <where>
          <if test="term != null and numericId != null"> AND (id=#{numericId} OR EXISTS (SELECT 1 FROM user_phone_fragments f WHERE f.user_id=users.id AND f.fragment_index=#{term}) OR chronoflow_number COLLATE "C"=CAST(#{query} AS text) COLLATE "C") </if>
          <if test="term != null and numericId == null"> AND (EXISTS (SELECT 1 FROM user_phone_fragments f WHERE f.user_id=users.id AND f.fragment_index=#{term}) OR chronoflow_number COLLATE "C"=CAST(#{query} AS text) COLLATE "C") </if>
          <if test="status == 'active'"> AND disabled=false </if>
          <if test="status == 'disabled'"> AND disabled=true </if>
        </where>
        """;
    @Select("<script>SELECT count(*) FROM users " + FILTER + "</script>")
    int count(@Param("term") String term, @Param("query") String query, @Param("numericId") Long numericId, @Param("status") String status);
    @Select("<script>SELECT id,phone,nickname,disabled,created_at,chronoflow_number FROM users " + FILTER + " ORDER BY id DESC LIMIT #{size} OFFSET #{offset}</script>")
    List<UserRow> list(@Param("term") String term, @Param("query") String query, @Param("numericId") Long numericId, @Param("status") String status, @Param("size") int size, @Param("offset") long offset);
    @Select("SELECT id,phone,nickname,disabled,created_at,chronoflow_number FROM users WHERE id=#{id}")
    UserRow find(@Param("id") long id);
    @Select("SELECT COALESCE((SELECT verified FROM real_name_verifications WHERE user_id=#{id}),false)")
    boolean verified(@Param("id") long id);
    @Select("SELECT id,actor_kind,action,target_type,target_id,result,reason,detail::text AS detail,created_at FROM audit_logs WHERE action='user.status_change' AND target_type='user' AND target_id=#{target} ORDER BY id DESC LIMIT 20")
    List<Audit> statusHistory(@Param("target") String target);
    @Select("SELECT disabled FROM users WHERE id=#{id} FOR UPDATE")
    Boolean lockStatus(@Param("id") long id);
    @Update("UPDATE users SET disabled=#{disabled} WHERE id=#{id}")
    void changeStatus(@Param("id") long id, @Param("disabled") boolean disabled);
    @Select("SELECT COUNT(*) FROM users") int legacyCount();
    @Select("SELECT id,phone,disabled,created_at FROM users ORDER BY id DESC LIMIT #{limit} OFFSET #{offset}")
    List<LegacyUserRow> legacyUsers(@Param("limit") int limit, @Param("offset") long offset);
    record UserRow(long id, String phone, String nickname, boolean disabled, OffsetDateTime createdAt, String chronoflowNumber) {}
    record LegacyUserRow(long id, String phone, boolean disabled, OffsetDateTime createdAt) {}
    record Audit(long id, String actorKind, String action, String targetType, String targetId, String result, String reason, String detail, OffsetDateTime createdAt) {}
}
