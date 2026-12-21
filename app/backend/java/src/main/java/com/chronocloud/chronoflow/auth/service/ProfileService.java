package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.auth.model.ChronoflowNumberRequest;
import com.chronocloud.chronoflow.auth.model.ChronoflowNumberResponse;
import com.chronocloud.chronoflow.auth.model.NicknameRequest;
import com.chronocloud.chronoflow.auth.model.NicknameResponse;
import com.chronocloud.chronoflow.auth.model.ProfileResponse;
import com.chronocloud.chronoflow.auth.repository.ProfileRepository;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.OkResponse;
import com.chronocloud.chronoflow.common.security.ContactData;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProfileService {
    private final ProfileRepository repository;
    private final ObjectStore storage;
    private final RealNameSupport identitySupport;
    private final AttachmentService attachments;
    private final ContactData contacts;
    @Value("${AVATAR_CLEANUP_GRACE_SECONDS:60}") private int cleanupGraceSeconds;

    public ProfileService(ProfileRepository repository, ObjectStore storage, RealNameSupport identitySupport,
            AttachmentService attachments, ContactData contacts) {
        this.repository = repository;
        this.storage = storage;
        this.identitySupport = identitySupport;
        this.attachments = attachments;
        this.contacts = contacts;
    }

    public ProfileResponse me(long userId) {
        var u = repository.find(userId);
        if (u == null) throw ApiException.notFound("账号不存在");
        String phone = contacts.decryptPhone(userId, u.phone());
        boolean verified = Boolean.TRUE.equals(u.verified());
        String realName = null;
        String maskedId = null;
        if (verified && u.encryptedName() != null && u.encryptedId() != null) {
            try {
                realName = identitySupport.decrypt(u.encryptedName());
                maskedId = maskIdentity(identitySupport.decrypt(u.encryptedId()));
            } catch (Exception exception) {
                LoggerFactory.getLogger(ProfileService.class)
                        .warn("Could not decrypt verified identity details for user {}", userId);
            }
        }
        return new ProfileResponse(u.id(), phone, u.chronoflowNumber(), availableAt(u.chronoflowNumberChangedAt(), true),
                displayNickname(phone, u.nickname()), storage.avatarUrl(u.avatarKey()),
                availableAt(u.nicknameUpdatedAt(), false), contacts.decryptEmail(userId, u.email()),
                verified, identitySupport.configured(),
                verified ? "verified" : (u.certifyId() == null ? "unverified" : "pending"),
                realName, maskedId);
    }

    @Transactional
    public ChronoflowNumberResponse updateChronoflowNumber(long userId, ChronoflowNumberRequest body) {
        var current = repository.lockNumber(userId);
        if (current == null) throw ApiException.notFound("账号不存在");
        String number = body.number();
        if (number.equals(current.chronoflowNumber())) {
            throw ApiException.badRequest("时纪号未改变");
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        if (current.chronoflowNumberChangedAt() != null
                && current.chronoflowNumberChangedAt().plusYears(1).isAfter(now)) {
            throw ApiException.tooManyRequests("时纪号每年只能修改一次");
        }
        if (!repository.claimNumber(number)) throw ApiException.conflict("该时纪号已被使用或处于保留期");
        try {
            repository.updateNumber(userId, number, now);
            repository.reserveNumber(current.chronoflowNumber(), now.plusYears(1));
        } catch (org.springframework.dao.DuplicateKeyException e) {
            throw ApiException.conflict("该时纪号已被使用");
        }
        return new ChronoflowNumberResponse(number, now.plusYears(1).toString());
    }

    @Transactional
    public OkResponse deleteAccount(long userId) {
        var rows = repository.lockAvatar(userId);
        if (rows.isEmpty()) throw ApiException.notFound("账号不存在");
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        queueAvatarDelete(rows.getFirst(), now);
        repository.pendingAvatarKeys(userId).forEach(pending -> {
            OffsetDateTime afterExpiry = pending.expires() == null ? now
                    : pending.expires().plusSeconds(Math.max(1, cleanupGraceSeconds));
            queueAvatarDelete(pending.key(), afterExpiry.isBefore(now) ? now : afterExpiry);
        });
        attachments.deleteAllForUser(userId);
        var number = repository.lockNumber(userId);
        if (number == null) throw ApiException.notFound("账号不存在");
        repository.reserveNumber(number.chronoflowNumber(), now.plusYears(1));
        repository.deleteAccountData(userId);
        return new OkResponse(true);
    }

    private void queueAvatarDelete(String key, OffsetDateTime when) {
        if (key != null && !key.isBlank()) repository.queueAvatarDeleteAt(key, when);
    }

    @Transactional
    public NicknameResponse updateNickname(long userId, NicknameRequest body) {
        var user = repository.lockNickname(userId);
        if (user == null) throw ApiException.notFound("账号不存在");
        String newNickname = body.nickname().trim();
        if (newNickname.isEmpty() || newNickname.codePointCount(0, newNickname.length()) > 20) {
            throw ApiException.unprocessable("昵称长度须为 1 到 20 个字符");
        }
        String phone = contacts.decryptPhone(userId, user.phone());
        String current = displayNickname(phone, user.nickname());
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        OffsetDateTime availableAt = user.nicknameUpdatedAt() == null ? null : user.nicknameUpdatedAt().plusDays(3);
        if (current.equals(newNickname)) {
            return new NicknameResponse(current, availableAt == null ? null : availableAt.toString());
        }
        if (availableAt != null && now.isBefore(availableAt)) {
            throw ApiException.tooManyRequests("昵称每 3 天可修改一次，请在 " + availableAt + " 后再试");
        }
        repository.updateNickname(userId, newNickname, now);
        return new NicknameResponse(newNickname, now.plusDays(3).toString());
    }

    private static String displayNickname(String phone, String nickname) {
        return nickname == null || nickname.isBlank()
                ? phone.substring(Math.max(0, phone.length() - 4)) + "用户" : nickname;
    }

    private static String availableAt(OffsetDateTime changedAt, boolean yearly) {
        if (changedAt == null) return null;
        return (yearly ? changedAt.plusYears(1) : changedAt.plusDays(3)).toString();
    }

    private static String maskIdentity(String identity) {
        return identity.substring(0, Math.min(3, identity.length()))
                + "*".repeat(Math.max(0, identity.length() - 7))
                + identity.substring(Math.max(0, identity.length() - 4));
    }
}
