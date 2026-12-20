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
    @Select("SELECT avatar_key FROM users WHERE id=#{userId} FOR UPDATE")
    List<String> lockAvatar(@Param("userId") long userId);
    @Select("SELECT object_key,expires_at FROM avatar_upload_intents WHERE user_id=#{userId}")
    List<PendingAvatar> pendingAvatarKeys(@Param("userId") long userId);
    @Insert("INSERT INTO avatar_object_cleanups(object_key,attempts,next_attempt_at,created_at) VALUES (#{key},0,#{when},now()) "
            + "ON CONFLICT (object_key) DO UPDATE SET next_attempt_at=GREATEST(avatar_object_cleanups.next_attempt_at, EXCLUDED.next_attempt_at)")
    void queueAvatarDeleteAt(@Param("key") String key, @Param("when") OffsetDateTime when);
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
}
