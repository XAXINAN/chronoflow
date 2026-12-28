package com.chronocloud.chronoflow.org.service;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.model.DeleteResponse;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.mapper.GroupContentMapper;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.AnnouncementEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.InvitationEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.JoinRequestEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushPreferenceEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.AnnouncementRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.CreateGroupRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupAvatarRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.InviteUserRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.JoinGroupRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.MemberRoleRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.PushPreferenceRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.TransferOwnerRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.UpdateGroupRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.AnnouncementView;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupView;
import com.chronocloud.chronoflow.org.model.GroupResponses.InvitationView;
import com.chronocloud.chronoflow.org.model.GroupResponses.InviteCodeView;
import com.chronocloud.chronoflow.org.model.GroupResponses.JoinRequestView;
import com.chronocloud.chronoflow.org.model.GroupResponses.JoinResultView;
import com.chronocloud.chronoflow.org.model.GroupResponses.MemberView;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupService {
    private static final String INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final String JOIN_LINK_PREFIX = "chronocloud://group/join?code=";
    private final SecureRandom random = new SecureRandom();

    private final GroupMapper mapper;
    private final GroupContentMapper content;
    private final GroupAccess access;
    private final GroupPayloadCodec codec;
    private final GroupNotificationService notifications;
    private final AttachmentService attachments;

    public GroupService(GroupMapper mapper, GroupContentMapper content, GroupAccess access,
                        GroupPayloadCodec codec, GroupNotificationService notifications,
                        AttachmentService attachments) {
        this.mapper = mapper;
        this.content = content;
        this.access = access;
        this.codec = codec;
        this.notifications = notifications;
        this.attachments = attachments;
    }

    public Pagination.PageResult<GroupView> list(long userId, Integer limit, Integer offset) {
        Pagination.Page page = Pagination.page(limit, offset);
        long total = mapper.countGroupsForUser(userId);
        List<GroupView> items = mapper.listGroupsForUser(userId, page.limit(), page.offset()).stream()
                .map(group -> groupView(userId, group)).toList();
        return page.result(items, total);
    }

    @Transactional
    public GroupView create(long userId, CreateGroupRequest request) {
        String name = requireName(request.name());
        String description = GroupAccess.trimToNull(request.description());
        String joinMode = GroupAccess.normalizeJoinMode(request.join_mode());
        long groupId = mapper.nextGroupId();
        String avatarKey = request.avatar_attachment_id() == null ? null
                : attachments.claimUnboundImage(userId, request.avatar_attachment_id());

        GroupEntity group = new GroupEntity();
        group.id = groupId;
        group.ownerId = userId;
        group.joinMode = joinMode;
        group.inviteCode = newInviteCode();
        group.inviteCodeVersion = 1;
        group.avatarKey = avatarKey;
        group.protectedPayload = codec.encryptGroup(groupId, new GroupPayloadCodec.GroupValues(name, description));
        mapper.insertGroup(group);
        mapper.activateMember(groupId, userId, "owner");
        if (request.announcement() != null && !request.announcement().isBlank()) {
            insertAnnouncement(groupId, userId, request.announcement().trim(), false);
        }
        return groupView(userId, access.requireGroup(groupId));
    }

    public GroupView get(long userId, long groupId) {
        GroupEntity group = access.requireGroup(groupId);
        access.requireActiveMember(groupId, userId);
        return groupView(userId, group);
    }

    @Transactional
    public GroupView update(long userId, long groupId, UpdateGroupRequest request) {
        GroupEntity group = access.lockGroup(groupId);
        GroupMemberEntity actor = access.requireManager(groupId, userId);
        String name = requireName(request.name());
        String description = GroupAccess.trimToNull(request.description());
        String joinMode = GroupAccess.normalizeJoinMode(request.join_mode());
        String avatarKey = group.avatarKey;
        String replacedAvatar = null;
        if (request.avatar_attachment_id() != null) {
            replacedAvatar = group.avatarKey;
            avatarKey = attachments.claimUnboundImage(userId, request.avatar_attachment_id());
        }
        String payload = codec.encryptGroup(groupId, new GroupPayloadCodec.GroupValues(name, description));
        mapper.updateGroup(groupId, payload, joinMode, avatarKey);
        if (replacedAvatar != null && !replacedAvatar.isBlank() && !replacedAvatar.equals(avatarKey)) {
            attachments.queueObjectKey(replacedAvatar);
        }
        group = access.requireGroup(groupId);
        return groupView(actor.userId, group);
    }

    @Transactional
    public GroupView updateAvatar(long userId, long groupId, GroupAvatarRequest request) {
        GroupEntity group = access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        String oldKey = group.avatarKey;
        String newKey = attachments.claimUnboundImage(userId, request.attachment_id());
        mapper.updateGroupAvatar(groupId, newKey);
        if (oldKey != null && !oldKey.isBlank() && !oldKey.equals(newKey)) attachments.queueObjectKey(oldKey);
        return groupView(userId, access.requireGroup(groupId));
    }

    public InviteCodeView inviteCode(long userId, long groupId) {
        GroupEntity group = access.requireGroup(groupId);
        access.requireManager(groupId, userId);
        return new InviteCodeView(group.inviteCode, group.inviteCodeVersion, joinLink(group.inviteCode));
    }

    @Transactional
    public InviteCodeView resetInviteCode(long userId, long groupId) {
        GroupEntity group = access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        String code = newInviteCode();
        int version = (group.inviteCodeVersion == null ? 1 : group.inviteCodeVersion) + 1;
        mapper.resetInviteCode(groupId, code, version);
        return new InviteCodeView(code, version, joinLink(code));
    }

    @Transactional
    public JoinResultView joinByCode(long userId, JoinGroupRequest request) {
        String code = request.invite_code().trim().toUpperCase(Locale.ROOT);
        GroupEntity group = mapper.lockGroupByInviteCode(code);
        if (group == null) throw ApiException.notFound("邀请码无效");
        var values = codec.decryptGroup(group.id, group.protectedPayload);
        GroupMemberEntity existing = mapper.findMember(group.id, userId);
        if (existing != null && "active".equals(existing.status)) {
            return new JoinResultView("joined", group.id, values.name(), null);
        }
        if (mapper.countActiveMembers(group.id) >= GroupAccess.MAX_MEMBERS) {
            throw ApiException.conflict("群组人数已达上限");
        }
        boolean removed = existing != null && Boolean.TRUE.equals(existing.everRemoved);
        if (removed || "approval".equals(group.joinMode)) {
            JoinRequestEntity pending = mapper.findPendingJoinRequest(group.id, userId);
            if (pending == null) {
                long requestId = mapper.nextJoinRequestId();
                JoinRequestEntity requestEntity = new JoinRequestEntity();
                requestEntity.id = requestId;
                requestEntity.groupId = group.id;
                requestEntity.userId = userId;
                requestEntity.source = removed ? "rejoin" : normalizedSource(request.source());
                mapper.insertJoinRequest(requestEntity);
                pending = mapper.findPendingJoinRequest(group.id, userId);
                notifyManagers(group.id, "入群申请", "有成员申请加入「" + values.name() + "」，请及时审核。",
                        "join-request", Long.toString(requestEntity.id), requestEntity.id.toString(), userId);
            }
            return new JoinResultView("pending", group.id, values.name(), pending.id);
        }
        mapper.activateMember(group.id, userId, "member");
        return new JoinResultView("joined", group.id, values.name(), null);
    }

    @Transactional
    public InvitationView inviteUser(long actorId, long groupId, InviteUserRequest request) {
        GroupEntity group = access.lockGroup(groupId);
        access.requireManager(groupId, actorId);
        UserPublicEntity invitee = mapper.findUserByNumber(request.chronoflow_number().trim());
        if (invitee == null) throw ApiException.notFound("未找到该时纪号对应的用户");
        if (invitee.id == actorId) throw ApiException.unprocessable("不能邀请自己");
        if (mapper.findActiveMember(groupId, invitee.id) != null) {
            throw ApiException.conflict("该用户已在群组中");
        }
        if (mapper.countActiveMembers(groupId) >= GroupAccess.MAX_MEMBERS) {
            throw ApiException.conflict("群组人数已达上限");
        }
        InvitationEntity existing = mapper.findPendingInvitation(groupId, invitee.id);
        if (existing != null) return invitationView(access.requireUser(actorId), group, existing);

        long id = mapper.nextInvitationId();
        InvitationEntity invitation = new InvitationEntity();
        invitation.id = id;
        invitation.groupId = groupId;
        invitation.inviterId = actorId;
        invitation.inviteeId = invitee.id;
        mapper.insertInvitation(invitation);
        var groupValues = codec.decryptGroup(groupId, group.protectedPayload);
        notifications.notifyUsers(List.of(invitee.id), groupId, "group_invitation", "invitation", Long.toString(id),
                "收到群组邀请", "邀请你加入「" + groupValues.name() + "」。", "invite:" + id);
        return invitationView(access.requireUser(actorId), group, invitation);
    }

    public Pagination.PageResult<InvitationView> listInvitations(long userId, Integer limit, Integer offset) {
        Pagination.Page page = Pagination.page(limit, offset);
        long total = mapper.countPendingInvitations(userId);
        List<InvitationView> items = new ArrayList<>();
        for (InvitationEntity invitation : mapper.listPendingInvitations(userId, page.limit(), page.offset())) {
            GroupEntity group = mapper.findGroup(invitation.groupId);
            if (group == null) continue;
            items.add(invitationView(access.requireUser(invitation.inviterId), group, invitation));
        }
        return page.result(items, total);
    }

    @Transactional
    public JoinResultView acceptInvitation(long userId, long invitationId) {
        InvitationEntity invitation = requireInvitation(invitationId, userId);
        GroupEntity group = access.lockGroup(invitation.groupId);
        if (mapper.countActiveMembers(group.id) >= GroupAccess.MAX_MEMBERS) {
            throw ApiException.conflict("群组人数已达上限");
        }
        var values = codec.decryptGroup(group.id, group.protectedPayload);
        GroupMemberEntity existing = mapper.findMember(group.id, userId);
        if (existing != null && "active".equals(existing.status)) {
            mapper.respondInvitation(invitation.id, "accepted");
            return new JoinResultView("joined", group.id, values.name(), null);
        }
        boolean removed = existing != null && Boolean.TRUE.equals(existing.everRemoved);
        if (removed) {
            JoinRequestEntity pending = mapper.findPendingJoinRequest(group.id, userId);
            if (pending == null) {
                long requestId = mapper.nextJoinRequestId();
                JoinRequestEntity request = new JoinRequestEntity();
                request.id = requestId;
                request.groupId = group.id;
                request.userId = userId;
                request.source = "rejoin";
                mapper.insertJoinRequest(request);
                pending = mapper.findPendingJoinRequest(group.id, userId);
                notifyManagers(group.id, "入群申请", "曾被移出的成员申请重新加入「" + values.name() + "」。",
                        "join-request", Long.toString(requestId), Long.toString(requestId), userId);
            }
            mapper.respondInvitation(invitation.id, "accepted");
            return new JoinResultView("pending", group.id, values.name(), pending.id);
        }
        mapper.activateMember(group.id, userId, "member");
        mapper.respondInvitation(invitation.id, "accepted");
        return new JoinResultView("joined", group.id, values.name(), null);
    }

    @Transactional
    public void declineInvitation(long userId, long invitationId) {
        InvitationEntity invitation = requireInvitation(invitationId, userId);
        mapper.respondInvitation(invitation.id, "declined");
    }

    public Pagination.PageResult<JoinRequestView> listJoinRequests(long userId, long groupId, String status,
                                                                   Integer limit, Integer offset) {
        access.requireManager(groupId, userId);
        String normalizedStatus = status == null || status.isBlank() ? null : status.trim().toLowerCase(Locale.ROOT);
        if (normalizedStatus != null && !List.of("pending", "approved", "rejected", "cancelled").contains(normalizedStatus)) {
            throw ApiException.unprocessable("申请状态无效");
        }
        Pagination.Page page = Pagination.page(limit, offset);
        long total = mapper.countJoinRequests(groupId, normalizedStatus);
        GroupEntity group = access.requireGroup(groupId);
        String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
        List<JoinRequestEntity> rows = mapper.listJoinRequests(groupId, normalizedStatus, page.limit(), page.offset());
        Map<Long, UserPublicEntity> users = usersByIds(rows.stream().map(row -> row.userId).toList());
        List<JoinRequestView> items = rows.stream().map(row -> {
                    UserPublicEntity user = users.get(row.userId);
                    return new JoinRequestView(row.id, groupId, groupName, row.userId, access.displayName(user),
                            user == null ? null : user.chronoflowNumber, access.avatarUrl(user == null ? null : user.avatarKey),
                            row.source, row.status, row.createdAt);
                }).toList();
        return page.result(items, total);
    }

    @Transactional
    public JoinRequestView approveJoinRequest(long actorId, long groupId, long requestId) {
        access.lockGroup(groupId);
        access.requireManager(groupId, actorId);
        JoinRequestEntity request = mapper.lockJoinRequest(requestId);
        if (request == null || request.groupId != groupId) throw ApiException.notFound("入群申请不存在");
        if (!"pending".equals(request.status)) throw ApiException.conflict("该申请已处理");
        if (mapper.countActiveMembers(groupId) >= GroupAccess.MAX_MEMBERS) {
            throw ApiException.conflict("群组人数已达上限，请空出名额后再处理");
        }
        mapper.activateMember(groupId, request.userId, "member");
        if (mapper.decideJoinRequest(requestId, "approved", actorId) == 0) {
            throw ApiException.conflict("该申请已处理，请刷新后重试");
        }
        request.status = "approved";
        GroupEntity group = access.requireGroup(groupId);
        String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
        notifications.notifyUsers(List.of(request.userId), groupId, "join_approved", "group", Long.toString(groupId),
                "入群申请已通过", "你已加入「" + groupName + "」。", "join-approved:" + requestId);
        return joinRequestView(groupId, groupName, mapper.findActiveMember(groupId, request.userId), request);
    }

    @Transactional
    public JoinRequestView rejectJoinRequest(long actorId, long groupId, long requestId) {
        access.lockGroup(groupId);
        access.requireManager(groupId, actorId);
        JoinRequestEntity request = mapper.lockJoinRequest(requestId);
        if (request == null || request.groupId != groupId) throw ApiException.notFound("入群申请不存在");
        if (!"pending".equals(request.status)) throw ApiException.conflict("该申请已处理");
        if (mapper.decideJoinRequest(requestId, "rejected", actorId) == 0) {
            throw ApiException.conflict("该申请已处理，请刷新后重试");
        }
        request.status = "rejected";
        GroupEntity group = access.requireGroup(groupId);
        String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
        notifications.notifyUsers(List.of(request.userId), groupId, "join_rejected", "group", Long.toString(groupId),
                "入群申请未通过", "你加入「" + groupName + "」的申请未通过。", "join-rejected:" + requestId);
        return joinRequestView(groupId, groupName, null, request);
    }

    @Transactional
    public MemberView setMemberRole(long actorId, long groupId, long targetUserId, MemberRoleRequest request) {
        access.lockGroup(groupId);
        access.requireOwner(groupId, actorId);
        GroupMemberEntity target = requireActiveTarget(groupId, targetUserId);
        if ("owner".equals(target.role)) throw ApiException.forbidden("不能修改群主身份");
        String role = request.role().trim().toLowerCase(Locale.ROOT);
        if (!List.of("admin", "member").contains(role)) {
            throw ApiException.unprocessable("角色只能是管理员或普通成员");
        }
        if ("admin".equals(role) && !"admin".equals(target.role)
                && mapper.countActiveAdmins(groupId) >= GroupAccess.MAX_ADMINS_INCLUDING_OWNER) {
            throw ApiException.conflict("每个群最多 5 名管理员（含群主）");
        }
        if (!role.equals(target.role)) {
            mapper.setRole(groupId, targetUserId, role);
            GroupEntity group = access.requireGroup(groupId);
            String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
            notifications.notifyUsers(List.of(targetUserId), groupId, "group_role_changed", "group", Long.toString(groupId),
                    "群角色已变更", "你在「" + groupName + "」的角色已变更为" + ("admin".equals(role) ? "管理员" : "普通成员") + "。",
                    "role:" + targetUserId + ":" + role + ":" + System.currentTimeMillis());
        }
        target.role = role;
        return memberView(target, access.requireUser(targetUserId));
    }

    @Transactional
    public DeleteResponse removeMember(long actorId, long groupId, long targetUserId) {
        access.lockGroup(groupId);
        GroupMemberEntity actor = access.requireManager(groupId, actorId);
        GroupMemberEntity target = requireActiveTarget(groupId, targetUserId);
        if ("owner".equals(target.role)) throw ApiException.forbidden("群主不能被移出群组");
        if (actorId == targetUserId) throw ApiException.unprocessable("退出群组请使用退群入口");
        if ("admin".equals(actor.role) && "admin".equals(target.role)) {
            throw ApiException.forbidden("管理员只能移出普通成员");
        }
        GroupEntity group = access.requireGroup(groupId);
        String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
        mapper.removeMember(groupId, targetUserId);
        notifications.notifyUsers(List.of(targetUserId), groupId, "removed_from_group", "group", Long.toString(groupId),
                "已被移出群组", "你已被移出「" + groupName + "」。", "removed:" + targetUserId + ":" + System.currentTimeMillis());
        return new DeleteResponse(true);
    }

    @Transactional
    public DeleteResponse leave(long userId, long groupId) {
        access.lockGroup(groupId);
        GroupMemberEntity actor = access.requireActiveMember(groupId, userId);
        if ("owner".equals(actor.role)) throw ApiException.unprocessable("群主需先移交群主身份或解散群组");
        mapper.leaveMember(groupId, userId);
        notifyManagers(groupId, "成员退出群组", "有成员退出了群组。", "group", Long.toString(groupId),
                "leave:" + userId + ":" + System.currentTimeMillis(), userId);
        return new DeleteResponse(true);
    }

    @Transactional
    public MemberView transferOwner(long actorId, long groupId, TransferOwnerRequest request) {
        access.lockGroup(groupId);
        GroupMemberEntity actor = access.requireOwner(groupId, actorId);
        long targetId = request.user_id();
        if (targetId == actorId) throw ApiException.unprocessable("不能将群主移交给自己");
        GroupMemberEntity target = requireActiveTarget(groupId, targetId);
        String previousTargetRole = "admin".equals(target.role) ? "admin" : "member";
        mapper.setRole(groupId, actorId, previousTargetRole);
        mapper.setRole(groupId, targetId, "owner");
        mapper.updateOwner(groupId, targetId);
        GroupEntity group = access.requireGroup(groupId);
        String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
        notifications.notifyUsers(List.of(targetId), groupId, "owner_transferred", "group", Long.toString(groupId),
                "你已成为群主", "你现在是「" + groupName + "」的群主。", "owner:" + targetId + ":" + System.currentTimeMillis());
        actor.role = previousTargetRole;
        target.role = "owner";
        return memberView(target, access.requireUser(targetId));
    }

    @Transactional
    public DeleteResponse dissolve(long actorId, long groupId) {
        GroupEntity group = access.lockGroup(groupId);
        access.requireOwner(groupId, actorId);
        var values = codec.decryptGroup(groupId, group.protectedPayload);
        List<Long> memberIds = access.activeMemberIds(groupId);
        for (Long eventId : content.listEventIdsByGroup(groupId)) attachments.queueForGroupEvent(eventId);
        for (Long todoId : content.listTodoIdsByGroup(groupId)) attachments.queueForGroupTodo(todoId);
        if (group.avatarKey != null && !group.avatarKey.isBlank()) attachments.queueObjectKey(group.avatarKey);
        notifications.notifyUsers(memberIds, groupId, "group_dissolved", "group", Long.toString(groupId),
                "群组已解散", "「" + values.name() + "」已由群主解散。", "dissolved:" + groupId + ":" + System.currentTimeMillis());
        if (mapper.deleteGroup(groupId) == 0) throw ApiException.notFound("群组不存在");
        return new DeleteResponse(true);
    }

    public Pagination.PageResult<MemberView> listMembers(long actorId, long groupId, boolean includeInactive,
                                                         Integer limit, Integer offset) {
        GroupMemberEntity actor = access.requireActiveMember(groupId, actorId);
        if (includeInactive && !access.isManager(actor)) throw ApiException.forbidden("仅群主或管理员可查看历史成员");
        List<GroupMemberEntity> rows = includeInactive ? mapper.listAllMembers(groupId) : mapper.listActiveMembers(groupId);
        Pagination.Page page = Pagination.page(limit, offset);
        int from = Math.min(page.offset(), rows.size());
        int to = Math.min(from + page.limit(), rows.size());
        Map<Long, UserPublicEntity> users = usersByIds(rows.subList(from, to).stream().map(row -> row.userId).toList());
        List<MemberView> items = rows.subList(from, to).stream()
                .map(row -> memberView(row, users.get(row.userId))).toList();
        return page.result(items, rows.size());
    }

    public Pagination.PageResult<AnnouncementView> listAnnouncements(long userId, long groupId,
                                                                     Integer limit, Integer offset) {
        access.requireActiveMember(groupId, userId);
        Pagination.Page page = Pagination.page(limit, offset);
        long total = mapper.countAnnouncements(groupId);
        List<AnnouncementEntity> rows = mapper.listAnnouncements(groupId, page.limit(), page.offset());
        Map<Long, UserPublicEntity> authors = usersByIds(rows.stream().map(row -> row.authorId)
                .filter(java.util.Objects::nonNull).toList());
        return page.result(rows.stream().map(row -> announcementView(groupId, row, authors)).toList(), total);
    }

    @Transactional
    public AnnouncementView createAnnouncement(long userId, long groupId, AnnouncementRequest request) {
        access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        AnnouncementView view = insertAnnouncement(groupId, userId, request.content().trim(), true);
        return view;
    }

    @Transactional
    public AnnouncementView updateAnnouncement(long userId, long groupId, long announcementId,
                                               AnnouncementRequest request) {
        access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        AnnouncementEntity current = mapper.findAnnouncement(groupId, announcementId);
        if (current == null) throw ApiException.notFound("群公告不存在");
        String payload = codec.encryptAnnouncement(groupId, announcementId,
                new GroupPayloadCodec.AnnouncementValues(request.content().trim()));
        mapper.updateAnnouncement(groupId, announcementId, payload);
        current.protectedPayload = payload;
        current.updatedAt = OffsetDateTime.now(ZoneOffset.UTC);
        List<Long> recipients = access.activeMemberIds(groupId).stream().filter(id -> id != userId).toList();
        GroupEntity group = access.requireGroup(groupId);
        String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
            notifications.notifyUsers(recipients, groupId, "announcement_updated", "announcement",
                Long.toString(announcementId), "群公告有更新", "「" + groupName + "」的群公告已更新。",
                "announcement:" + announcementId + ":" + System.currentTimeMillis());
        return announcementView(groupId, current, usersByIds(List.of(userId)));
    }

    @Transactional
    public DeleteResponse deleteAnnouncement(long userId, long groupId, long announcementId) {
        access.lockGroup(groupId);
        access.requireManager(groupId, userId);
        if (mapper.deleteAnnouncement(groupId, announcementId) == 0) throw ApiException.notFound("群公告不存在");
        return new DeleteResponse(true);
    }

    @Transactional
    public GroupView setPushPreference(long userId, long groupId, PushPreferenceRequest request) {
        access.requireActiveMember(groupId, userId);
        mapper.upsertPushPreference(groupId, userId, request.enabled());
        return groupView(userId, access.requireGroup(groupId));
    }

    private AnnouncementView insertAnnouncement(long groupId, long authorId, String content, boolean notify) {
        long id = mapper.nextAnnouncementId();
        AnnouncementEntity entity = new AnnouncementEntity();
        entity.id = id;
        entity.groupId = groupId;
        entity.authorId = authorId;
        entity.protectedPayload = codec.encryptAnnouncement(groupId, id,
                new GroupPayloadCodec.AnnouncementValues(content));
        mapper.insertAnnouncement(entity);
        entity.createdAt = OffsetDateTime.now(ZoneOffset.UTC);
        entity.updatedAt = entity.createdAt;
        if (notify) {
            GroupEntity group = access.requireGroup(groupId);
            String groupName = codec.decryptGroup(groupId, group.protectedPayload).name();
            List<Long> recipients = access.activeMemberIds(groupId).stream().filter(idValue -> idValue != authorId).toList();
            notifications.notifyUsers(recipients, groupId, "announcement_published", "announcement", Long.toString(id),
                    "新群公告", "「" + groupName + "」发布了新的群公告。", "announcement:" + id + ":" + System.currentTimeMillis());
        }
        return announcementView(groupId, entity, usersByIds(List.of(authorId)));
    }

    private GroupView groupView(long userId, GroupEntity group) {
        var values = codec.decryptGroup(group.id, group.protectedPayload);
        GroupMemberEntity member = mapper.findActiveMember(group.id, userId);
        boolean canManage = access.isManager(member);
        int memberCount = mapper.countActiveMembers(group.id);
        int adminCount = mapper.countActiveAdmins(group.id);
        AnnouncementEntity latest = mapper.latestAnnouncement(group.id);
        String latestContent = latest == null ? null
                : codec.decryptAnnouncement(group.id, latest.id, latest.protectedPayload).content();
        PushPreferenceEntity preference = mapper.findPushPreference(group.id, userId);
        boolean pushEnabled = preference == null || !Boolean.FALSE.equals(preference.pushEnabled);
        String inviteCode = canManage ? group.inviteCode : null;
        String qrPayload = canManage ? joinLink(group.inviteCode) : null;
        return new GroupView(group.id, group.ownerId, values.name(), values.description(), group.joinMode,
                access.avatarUrl(group.avatarKey), member == null ? null : member.role, memberCount, adminCount,
                latestContent, inviteCode, qrPayload, pushEnabled, group.createdAt);
    }

    private InvitationView invitationView(UserPublicEntity inviter, GroupEntity group, InvitationEntity invitation) {
        var values = codec.decryptGroup(group.id, group.protectedPayload);
        return new InvitationView(invitation.id, group.id, values.name(), access.avatarUrl(group.avatarKey),
                inviter.id, access.displayName(inviter), invitation.status, invitation.createdAt);
    }

    private InvitationEntity requireInvitation(long invitationId, long userId) {
        InvitationEntity invitation = mapper.lockInvitation(invitationId);
        if (invitation == null || invitation.inviteeId != userId) throw ApiException.notFound("邀请不存在");
        if (!"pending".equals(invitation.status)) throw ApiException.conflict("该邀请已处理");
        return invitation;
    }

    private GroupMemberEntity requireActiveTarget(long groupId, long userId) {
        GroupMemberEntity target = mapper.findActiveMember(groupId, userId);
        if (target == null) throw ApiException.notFound("群成员不存在");
        return target;
    }

    private JoinRequestView joinRequestView(long groupId, String groupName, GroupMemberEntity ignored,
                                            JoinRequestEntity request) {
        UserPublicEntity user = mapper.findUser(request.userId);
        return new JoinRequestView(request.id, groupId, groupName, request.userId, access.displayName(user),
                user == null ? null : user.chronoflowNumber, access.avatarUrl(user == null ? null : user.avatarKey),
                request.source, request.status, request.createdAt);
    }

    private MemberView memberView(GroupMemberEntity member, UserPublicEntity user) {
        return new MemberView(member.userId, user == null ? null : user.chronoflowNumber,
                access.displayName(user), access.avatarUrl(user == null ? null : user.avatarKey),
                member.role, member.status, member.joinedAt, Boolean.TRUE.equals(member.everRemoved));
    }

    private AnnouncementView announcementView(long groupId, AnnouncementEntity entity,
                                              Map<Long, UserPublicEntity> authors) {
        var values = codec.decryptAnnouncement(groupId, entity.id, entity.protectedPayload);
        UserPublicEntity author = entity.authorId == null ? null : authors.get(entity.authorId);
        return new AnnouncementView(entity.id, groupId, entity.authorId, access.displayName(author), values.content(),
                entity.createdAt, entity.updatedAt);
    }

    private Map<Long, UserPublicEntity> usersByIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) return Map.of();
        LinkedHashSet<Long> unique = new LinkedHashSet<>(ids);
        Map<Long, UserPublicEntity> result = new HashMap<>();
        for (UserPublicEntity user : mapper.findUsersByIds(List.copyOf(unique))) result.put(user.id, user);
        return result;
    }

    private void notifyManagers(long groupId, String title, String body, String referenceType,
                                String referenceId, String dedupeSeed, Long excludeUserId) {
        List<Long> managers = access.activeMembers(groupId).stream()
                .filter(member -> access.isManager(member))
                .map(member -> member.userId)
                .filter(id -> excludeUserId == null || !id.equals(excludeUserId))
                .toList();
        notifications.notifyUsers(managers, groupId, "group_management", referenceType, referenceId,
                title, body, dedupeSeed);
    }

    private String requireName(String value) {
        String name = value == null ? "" : value.trim();
        if (name.isEmpty()) throw ApiException.unprocessable("群名称不能为空");
        if (name.length() > 100) throw ApiException.unprocessable("群名称不能超过 100 个字符");
        return name;
    }

    private String newInviteCode() {
        for (int attempt = 0; attempt < 20; attempt += 1) {
            StringBuilder builder = new StringBuilder(10);
            for (int index = 0; index < 10; index += 1) {
                builder.append(INVITE_ALPHABET.charAt(random.nextInt(INVITE_ALPHABET.length())));
            }
            String code = builder.toString();
            if (mapper.findGroupByInviteCode(code) == null) return code;
        }
        throw ApiException.internalError("无法生成邀请码，请重试");
    }

    private static String joinLink(String code) {
        return JOIN_LINK_PREFIX + code;
    }

    private static String normalizedSource(String value) {
        if (value == null || value.isBlank()) return "code";
        String source = value.trim().toLowerCase(Locale.ROOT);
        return "qr".equals(source) ? "qr" : "code";
    }
}
