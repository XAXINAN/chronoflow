package com.chronocloud.chronoflow.auth.repository;

import com.chronocloud.chronoflow.auth.mapper.ProfileMapper;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Repository;

@Repository
public class ProfileRepository {
    private final ProfileMapper mapper;
    public ProfileRepository(ProfileMapper mapper) { this.mapper = mapper; }
    public Profile find(long userId) { return mapper.find(userId); }
    public List<String> lockAvatar(long userId) { return mapper.lockAvatar(userId); }
    public List<PendingAvatar> pendingAvatarKeys(long userId) { return mapper.pendingAvatarKeys(userId); }
    public void queueAvatarDeleteAt(String key, OffsetDateTime when) { mapper.queueAvatarDeleteAt(key, when); }
    public void deleteAccountData(long userId) {
        mapper.deleteIntents(userId); mapper.deleteTodos(userId); mapper.deleteEvents(userId);
        mapper.deleteEmail(userId); mapper.deleteRealName(userId); mapper.deleteUser(userId);
    }
    public NicknameProfile lockNickname(long userId) { return mapper.lockNickname(userId); }
    public void updateNickname(long userId, String nickname, OffsetDateTime now) { mapper.updateNickname(userId, nickname, now); }
    public record Profile(long id, String phone, String nickname, String avatarKey, OffsetDateTime nicknameUpdatedAt,
                          String email, Boolean verified, String certifyId, String encryptedName, String encryptedId) {}
    public record NicknameProfile(String phone, String nickname, OffsetDateTime nicknameUpdatedAt) {}
    public record PendingAvatar(String key, OffsetDateTime expires) {}
}
