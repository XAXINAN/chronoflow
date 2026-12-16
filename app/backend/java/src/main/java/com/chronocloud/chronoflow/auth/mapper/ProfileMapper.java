package com.chronocloud.chronoflow.auth.mapper;

import com.chronocloud.chronoflow.auth.repository.ProfileRepository.NicknameProfile;
import com.chronocloud.chronoflow.auth.repository.ProfileRepository.PendingAvatar;
import com.chronocloud.chronoflow.auth.repository.ProfileRepository.Profile;
import java.time.OffsetDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface ProfileMapper {
    @Select("SELECT u.id,u.phone,u.nickname,u.avatar_key,u.nickname_updated_at,e.email,r.verified,r.certify_id,r.encrypted_name,r.encrypted_id_number FROM users u LEFT JOIN email_bindings e ON e.user_id=u.id LEFT JOIN real_name_verifications r ON r.user_id=u.id WHERE u.id=#{userId}")
    Profile find(@Param("userId") long userId);
    @Select("SELECT COALESCE(t.code,t.slug) AS code,t.name AS name,p.name AS person_name,p.personnel_number,p.id AS person_id FROM tenant_persons p JOIN tenants t ON t.id=p.tenant_id WHERE p.user_id=#{userId} AND p.disabled=false AND t.disabled=false AND t.is_legacy=false ORDER BY (SELECT MIN(m.id) FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=p.id AND o.disabled=false) NULLS LAST,p.id LIMIT 1")
    TenantProfile tenantProfile(@Param("userId") long userId);
    @Select("SELECT o.name FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.person_id=#{personId} AND o.disabled=false ORDER BY o.id")
    List<String> organizations(@Param("personId") long personId);
    @Select("SELECT avatar_key FROM users WHERE id=#{userId} FOR UPDATE")
    List<String> lockAvatar(@Param("userId") long userId);
    @Select("SELECT (SELECT count(*) FROM department_accounts WHERE user_id=#{userId}) + (SELECT count(*) FROM tenant_administrator_identities WHERE user_id=#{userId} AND status='active')")
    int departmentAccountCount(@Param("userId") long userId);
    @Select("SELECT object_key,expires_at FROM avatar_upload_intents WHERE user_id=#{userId}")
    List<PendingAvatar> pendingAvatarKeys(@Param("userId") long userId);
    @Insert("INSERT INTO avatar_object_cleanups(object_key,attempts,next_attempt_at,created_at) VALUES (#{key},0,#{when},now()) "
            + "ON CONFLICT (object_key) DO UPDATE SET next_attempt_at=GREATEST(avatar_object_cleanups.next_attempt_at, EXCLUDED.next_attempt_at)")
    void queueAvatarDeleteAt(@Param("key") String key, @Param("when") OffsetDateTime when);
    @Delete("DELETE FROM agent_tool_call_audits WHERE user_id=#{userId}")
    void deleteAudits(@Param("userId") long userId);
    @Delete("DELETE FROM chat_messages m USING chat_conversations c WHERE m.conversation_id=c.id AND c.user_id=#{userId}")
    void deleteMessages(@Param("userId") long userId);
    @Delete("DELETE FROM chat_conversations WHERE user_id=#{userId}")
    void deleteConversations(@Param("userId") long userId);
    @Delete("DELETE FROM avatar_upload_intents WHERE user_id=#{userId}")
    void deleteIntents(@Param("userId") long userId);
    @Delete("DELETE FROM todos WHERE user_id=#{userId}")
    void deleteTodos(@Param("userId") long userId);
    @Delete("DELETE FROM events WHERE user_id=#{userId}")
    void deleteEvents(@Param("userId") long userId);
    @Delete("DELETE FROM email_bindings WHERE user_id=#{userId}")
    void deleteEmail(@Param("userId") long userId);
    @Delete("DELETE FROM real_name_verifications WHERE user_id=#{userId}")
    void deleteRealName(@Param("userId") long userId);
    @Delete("DELETE FROM users WHERE id=#{userId}")
    void deleteUser(@Param("userId") long userId);
    @Select("SELECT phone,nickname,nickname_updated_at FROM users WHERE id=#{userId} FOR UPDATE")
    NicknameProfile lockNickname(@Param("userId") long userId);
    @Update("UPDATE users SET nickname=#{nickname},nickname_updated_at=#{now} WHERE id=#{userId}")
    void updateNickname(@Param("userId") long userId, @Param("nickname") String nickname, @Param("now") OffsetDateTime now);
    record TenantProfile(String code, String name, String personName, String personnelNumber, Long personId) {}
}
