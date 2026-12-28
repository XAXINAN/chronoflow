package com.chronocloud.chronoflow.org.service;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.org.mapper.GroupContentMapper;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.TransferOwnerRequest;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class GroupServiceTest {
    private static final long GROUP_ID = 7L;
    private static final long OWNER_ID = 1L;
    private static final long TARGET_ID = 3L;

    @Test
    void transferringOwnerToMemberMakesFormerOwnerMember() {
        Fixture fixture = fixture("member");

        fixture.service.transferOwner(OWNER_ID, GROUP_ID, new TransferOwnerRequest(TARGET_ID));

        verify(fixture.mapper).setRole(GROUP_ID, OWNER_ID, "member");
        verify(fixture.mapper).setRole(GROUP_ID, TARGET_ID, "owner");
        verify(fixture.mapper).updateOwner(GROUP_ID, TARGET_ID);
    }

    @Test
    void transferringOwnerToAdminKeepsFormerOwnerAdmin() {
        Fixture fixture = fixture("admin");

        fixture.service.transferOwner(OWNER_ID, GROUP_ID, new TransferOwnerRequest(TARGET_ID));

        verify(fixture.mapper).setRole(GROUP_ID, OWNER_ID, "admin");
        verify(fixture.mapper).setRole(GROUP_ID, TARGET_ID, "owner");
        verify(fixture.mapper).updateOwner(GROUP_ID, TARGET_ID);
    }

    private Fixture fixture(String targetRole) {
        GroupMapper mapper = mock(GroupMapper.class);
        GroupContentMapper content = mock(GroupContentMapper.class);
        GroupAccess access = mock(GroupAccess.class);
        GroupPayloadCodec codec = mock(GroupPayloadCodec.class);
        GroupNotificationService notifications = mock(GroupNotificationService.class);
        AttachmentService attachments = mock(AttachmentService.class);
        GroupService service = new GroupService(mapper, content, access, codec, notifications, attachments);

        GroupEntity group = new GroupEntity();
        group.id = GROUP_ID;
        group.protectedPayload = "group-payload";
        GroupMemberEntity owner = member(OWNER_ID, "owner");
        GroupMemberEntity target = member(TARGET_ID, targetRole);
        UserPublicEntity targetUser = new UserPublicEntity();
        targetUser.id = TARGET_ID;
        targetUser.chronoflowNumber = "CF" + TARGET_ID;
        targetUser.nickname = "接任者";

        when(access.lockGroup(GROUP_ID)).thenReturn(group);
        when(access.requireOwner(GROUP_ID, OWNER_ID)).thenReturn(owner);
        when(access.requireGroup(GROUP_ID)).thenReturn(group);
        when(access.requireUser(TARGET_ID)).thenReturn(targetUser);
        when(access.displayName(targetUser)).thenReturn(targetUser.nickname);
        when(access.avatarUrl(any())).thenReturn(null);
        when(mapper.findActiveMember(GROUP_ID, TARGET_ID)).thenReturn(target);
        when(codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));
        return new Fixture(mapper, service);
    }

    private static GroupMemberEntity member(long userId, String role) {
        GroupMemberEntity member = new GroupMemberEntity();
        member.groupId = GROUP_ID;
        member.userId = userId;
        member.role = role;
        member.status = "active";
        member.joinedAt = OffsetDateTime.now(ZoneOffset.UTC);
        return member;
    }

    private record Fixture(GroupMapper mapper, GroupService service) {}
}
