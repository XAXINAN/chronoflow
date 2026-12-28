package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.storage.ObjectStore;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import org.springframework.stereotype.Component;

/** Shared group lookup, role checks and validation helpers. */
@Component
public class GroupAccess {
    public static final int MAX_MEMBERS = 200;
    public static final int MAX_ADMINS_INCLUDING_OWNER = 5;

    private final GroupMapper mapper;
    private final ObjectStore storage;

    public GroupAccess(GroupMapper mapper, ObjectStore storage) {
        this.mapper = mapper;
        this.storage = storage;
    }

    public GroupEntity requireGroup(long groupId) {
        GroupEntity group = mapper.findGroup(groupId);
        if (group == null) throw ApiException.notFound("群组不存在");
        return group;
    }

    public GroupEntity lockGroup(long groupId) {
        GroupEntity group = mapper.lockGroup(groupId);
        if (group == null) throw ApiException.notFound("群组不存在");
        return group;
    }

    public GroupMemberEntity requireActiveMember(long groupId, long userId) {
        GroupMemberEntity member = mapper.findActiveMember(groupId, userId);
        if (member == null) throw ApiException.notFound("群组不存在或无权访问");
        return member;
    }

    public GroupMemberEntity requireManager(long groupId, long userId) {
        GroupMemberEntity member = requireActiveMember(groupId, userId);
        if (!isManager(member)) throw ApiException.forbidden("仅群主或管理员可执行此操作");
        return member;
    }

    public GroupMemberEntity requireOwner(long groupId, long userId) {
        GroupMemberEntity member = requireActiveMember(groupId, userId);
        if (!"owner".equals(member.role)) throw ApiException.forbidden("仅群主可执行此操作");
        return member;
    }

    public boolean isManager(GroupMemberEntity member) {
        return member != null && ("owner".equals(member.role) || "admin".equals(member.role));
    }

    public boolean isManager(long groupId, long userId) {
        return isManager(mapper.findActiveMember(groupId, userId));
    }

    public List<Long> activeMemberIds(long groupId) {
        return mapper.listActiveMembers(groupId).stream().map(member -> member.userId).toList();
    }

    public List<GroupMemberEntity> activeMembers(long groupId) {
        return mapper.listActiveMembers(groupId);
    }

    public UserPublicEntity requireUser(long userId) {
        UserPublicEntity user = mapper.findUser(userId);
        if (user == null) throw ApiException.notFound("用户不存在");
        return user;
    }

    public String displayName(UserPublicEntity user) {
        if (user == null) return "已注销用户";
        if (user.nickname != null && !user.nickname.isBlank()) return user.nickname;
        return user.chronoflowNumber == null ? "用户 " + user.id : "时纪号 " + user.chronoflowNumber;
    }

    public String avatarUrl(String avatarKey) {
        return storage.avatarUrl(avatarKey);
    }

    public static String normalizeJoinMode(String value) {
        String mode = value == null || value.isBlank() ? "direct" : value.trim().toLowerCase(java.util.Locale.ROOT);
        if (!"direct".equals(mode) && !"approval".equals(mode)) {
            throw ApiException.unprocessable("加入方式只能是直接加入或管理员审核");
        }
        return mode;
    }

    public static String normalizeAudienceMode(String value) {
        String mode = value == null || value.isBlank() ? "all" : value.trim().toLowerCase(java.util.Locale.ROOT);
        if (!"all".equals(mode) && !"selected".equals(mode)) {
            throw ApiException.unprocessable("面向范围只能是全部成员或指定成员");
        }
        return mode;
    }

    public static List<Long> selectedMemberIds(String audienceMode, List<Long> memberIds, long groupId,
                                               List<Long> activeMemberIds) {
        if ("all".equals(audienceMode)) return List.of();
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        if (memberIds != null) {
            for (Long id : memberIds) {
                if (id == null || id <= 0) throw ApiException.unprocessable("指定成员 ID 无效");
                unique.add(id);
            }
        }
        if (unique.isEmpty()) throw ApiException.unprocessable("面向指定成员时至少选择一位成员");
        if (!activeMemberIds.containsAll(unique)) {
            throw ApiException.unprocessable("指定成员必须全部是当前群成员");
        }
        return List.copyOf(unique);
    }

    public static List<Long> selectedRecipientIds(String audienceMode, List<Long> memberIds, long groupId,
                                                  List<Long> activeMemberIds, long publisherId) {
        if ("all".equals(audienceMode)) return List.of();
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        if (memberIds != null) {
            for (Long id : memberIds) {
                if (id == null || id <= 0) throw ApiException.unprocessable("指定成员 ID 无效");
                if (id != publisherId) unique.add(id);
            }
        }
        if (unique.isEmpty()) throw ApiException.unprocessable("面向指定成员时至少选择一位接收成员");
        if (!activeMemberIds.containsAll(unique)) {
            throw ApiException.unprocessable("指定成员必须全部是当前群成员");
        }
        return List.copyOf(unique);
    }

    public static void validatePlace(String placeName, Double latitude, Double longitude) {
        if (placeName != null && (placeName.isBlank() || placeName.length() > 200)) {
            throw ApiException.unprocessable("地点名称不能为空且不超过 200 个字符");
        }
        if ((latitude == null) != (longitude == null)) {
            throw ApiException.unprocessable("地点坐标需同时提供");
        }
        if (latitude != null && placeName == null) {
            throw ApiException.unprocessable("包含坐标时必须填写地点名称");
        }
        if (latitude != null && (!Double.isFinite(latitude) || latitude < -90 || latitude > 90)) {
            throw ApiException.unprocessable("latitude invalid");
        }
        if (longitude != null && (!Double.isFinite(longitude) || longitude < -180 || longitude > 180)) {
            throw ApiException.unprocessable("longitude invalid");
        }
    }

    public static void validateTimeRange(OffsetDateTime startAt, OffsetDateTime endAt) {
        if (startAt == null && endAt == null) {
            throw ApiException.unprocessable("开始时间和结束时间至少填写一项");
        }
        if (startAt != null && endAt != null && endAt.isBefore(startAt)) {
            throw ApiException.unprocessable("结束时间不能早于开始时间");
        }
    }

    public static void validateDueAt(OffsetDateTime dueAt) {
        if (dueAt == null) {
            throw ApiException.unprocessable("群待办必须设置截止时间");
        }
        if (dueAt.getOffset() == null) {
            throw ApiException.unprocessable("截止时间必须包含时区");
        }
    }

    public static String trimToNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static List<Long> distinctPositive(List<Long> ids) {
        if (ids == null) return List.of();
        LinkedHashSet<Long> unique = new LinkedHashSet<>();
        for (Long id : ids) {
            if (id != null && id > 0) unique.add(id);
        }
        return new ArrayList<>(unique);
    }
}
