package com.chronocloud.chronoflow.auth.repository;

import com.chronocloud.chronoflow.auth.mapper.ProfileMapper;
import com.chronocloud.chronoflow.auth.model.ProfileRows.NicknameProfile;
import com.chronocloud.chronoflow.auth.model.ProfileRows.NumberProfile;
import com.chronocloud.chronoflow.auth.model.ProfileRows.PendingAvatar;
import com.chronocloud.chronoflow.auth.model.ProfileRows.Profile;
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
        // Object keys were queued by AttachmentService and AvatarService first; the
        // remaining user-owned rows cascade from users in the database.
        mapper.deleteUser(userId);
    }
    public NicknameProfile lockNickname(long userId) { return mapper.lockNickname(userId); }
    public void updateNickname(long userId, String nickname, OffsetDateTime now) { mapper.updateNickname(userId, nickname, now); }
    public NumberProfile lockNumber(long userId) { return mapper.lockNumber(userId); }
    public boolean claimNumber(String number) { return mapper.claimNumber(number) != null; }
    public void reserveNumber(String number, OffsetDateTime until) {
        if (mapper.reserveNumber(number, until) != 1) throw new IllegalStateException("Missing active number claim");
    }
    public void updateNumber(long userId, String number, OffsetDateTime now) { mapper.updateNumber(userId, number, now); }
}
