package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.auth.model.NicknameRequest;
import com.chronocloud.chronoflow.auth.repository.ProfileRepository;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Service
public class ProfileService {
    private final ProfileRepository repository;
    private final ProfileDataService profileData;
    private final AttachmentService attachments;
    @Value("${AVATAR_CLEANUP_GRACE_SECONDS:60}") private int cleanupGraceSeconds;

    public ProfileService(ProfileRepository repository, ProfileDataService profileData,
            AttachmentService attachments) {
        this.repository = repository;
        this.profileData = profileData;
        this.attachments = attachments;
    }

    public Map<String, Object> me(long userId) {
        var u = repository.find(userId);
        if (u == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "账号不存在");
        String phone = u.phone();
        OffsetDateTime nicknameAt = u.nicknameUpdatedAt();
        boolean verified = Boolean.TRUE.equals(u.verified());
        Map<String,Object> result = new java.util.LinkedHashMap<>();
        result.put("id",u.id()); result.put("phone",phone);
        result.put("nickname",u.nickname() == null || u.nickname().isBlank() ? phone.substring(Math.max(0, phone.length()-4))+"用户" : u.nickname());
        result.put("avatar_url",profileData.avatarUrl(u.avatarKey()));
        result.put("nickname_change_available_at",nicknameAt == null ? null : nicknameAt.plusDays(3).toString());
        result.put("email",u.email()); result.put("real_name_verified",verified);
        result.put("real_name_configured",profileData.realNameConfigured());
        result.put("real_name_status",verified ? "verified" : (u.certifyId() == null ? "unverified" : "pending"));
        String realName = null, maskedId = null;
        if (verified && u.encryptedName() != null && u.encryptedId() != null) {
            try {
                realName = profileData.decrypt(u.encryptedName());
                String identity = profileData.decrypt(u.encryptedId());
                maskedId = identity.substring(0, Math.min(3, identity.length()))
                        + "*".repeat(Math.max(0, identity.length() - 7))
                        + identity.substring(Math.max(0, identity.length() - 4));
            } catch (Exception exception) {
                org.slf4j.LoggerFactory.getLogger(ProfileService.class).warn("Could not decrypt verified identity details for user {}", userId);
            }
        }
        result.put("real_name",realName); result.put("real_name_id_number_masked",maskedId); result.put("tenant",repository.tenantProfile(userId));
        return result;
    }

    @Transactional
    public Map<String, Boolean> deleteAccount(long userId) {
        var rows = repository.lockAvatar(userId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "账号不存在");
        if (repository.departmentAccountCount(userId) > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "请先处理全部租户管理员和部门身份；主管理员需先完成交接");
        OffsetDateTime now=OffsetDateTime.now(ZoneOffset.UTC);
        queueAvatarDelete(rows.getFirst(), now);
        // Pending staging keys are still writable through their presigned PUT URL
        // until expiry, so defer their deletion until after that authorization can
        // no longer recreate the object.
        repository.pendingAvatarKeys(userId).forEach(pending -> {
            OffsetDateTime afterExpiry = pending.expires() == null ? now : pending.expires().plusSeconds(Math.max(1, cleanupGraceSeconds));
            queueAvatarDelete(pending.key(), afterExpiry.isBefore(now) ? now : afterExpiry);
        });
        // Queue every attachment object before the event/todo rows (and their
        // cascaded attachment rows) disappear; otherwise object keys are lost
        // and the OSS objects leak.
        attachments.deleteAllForUser(userId);
        repository.deleteAccountData(userId);
        return Map.of("ok",true);
    }

    private void queueAvatarDelete(String key,OffsetDateTime when) {
        if(key!=null&&!key.isBlank()) repository.queueAvatarDeleteAt(key,when);
    }

    @Transactional
    public Map<String, Object> updateNickname(long userId, NicknameRequest body) {
        var user = repository.lockNickname(userId);
        if (user == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "账号不存在");
        String newNickname = body.nickname().trim();
        if (newNickname.isEmpty() || newNickname.codePointCount(0, newNickname.length()) > 20)
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "昵称长度须为 1 到 20 个字符");
        String current = user.nickname() == null || user.nickname().isBlank()
                ? user.phone().substring(Math.max(0, user.phone().length() - 4)) + "用户" : user.nickname();
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        OffsetDateTime changedAt = user.nicknameUpdatedAt();
        OffsetDateTime availableAt = changedAt == null ? null : changedAt.plusDays(3);
        if (current.equals(newNickname)) {
            Map<String, Object> result = new java.util.LinkedHashMap<>();
            result.put("nickname", current);
            result.put("nickname_change_available_at", availableAt == null ? null : availableAt.toString());
            return result;
        }
        if (availableAt != null && now.isBefore(availableAt))
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "昵称每 3 天可修改一次，请在 " + availableAt + " 后再试");
        repository.updateNickname(userId, newNickname, now);
        return Map.of("nickname", newNickname, "nickname_change_available_at", now.plusDays(3).toString());
    }

}
