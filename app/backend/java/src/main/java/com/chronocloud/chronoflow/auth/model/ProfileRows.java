package com.chronocloud.chronoflow.auth.model;

import java.time.OffsetDateTime;

public final class ProfileRows {
    private ProfileRows() {}

    public record Profile(long id, String phone, String nickname, String avatarKey,
                          OffsetDateTime nicknameUpdatedAt, String chronoflowNumber,
                          OffsetDateTime chronoflowNumberChangedAt, String email, Boolean verified,
                          String certifyId, String encryptedName, String encryptedId) {}
    public record NumberProfile(String chronoflowNumber, OffsetDateTime chronoflowNumberChangedAt) {}
    public record NicknameProfile(String phone, String nickname, OffsetDateTime nicknameUpdatedAt) {}
    public record PendingAvatar(String key, OffsetDateTime expires) {}
}
