package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.chronocloud.chronoflow.attachment.service.AttachmentService;
import com.chronocloud.chronoflow.org.mapper.GroupContentMapper;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupTodoEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupTodoStateEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.TodoNudgeRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.TodoMemberStateView;
import com.chronocloud.chronoflow.org.model.GroupResponses.TodoProgressView;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class GroupTodoServiceTest {
    private static final long GROUP_ID = 7L;
    private static final long TODO_ID = 21L;
    private static final long PUBLISHER_ID = 1L;
    private static final long MEMBER_ID = 2L;
    private static final long LEFT_MEMBER_ID = 3L;

    @Test
    void progressKeepsInactiveMemberHistoryButCountsOnlyActiveRecipients() {
        Fixture fixture = fixture();
        GroupMemberEntity publisher = member(PUBLISHER_ID, "owner", "active");
        GroupMemberEntity activeMember = member(MEMBER_ID, "member", "active");
        GroupMemberEntity leftMember = member(LEFT_MEMBER_ID, "member", "left");
        GroupTodoStateEntity activeState = state(MEMBER_ID, true, true, null);
        GroupTodoStateEntity leftState = state(LEFT_MEMBER_ID, true, true, null);
        when(fixture.content.findTodo(TODO_ID)).thenReturn(fixture.todo);
        when(fixture.access.requireActiveMember(GROUP_ID, PUBLISHER_ID)).thenReturn(publisher);
        when(fixture.access.isManager(publisher)).thenReturn(true);
        when(fixture.content.listTodoAudience(TODO_ID)).thenReturn(List.of());
        when(fixture.groups.listAllMembers(GROUP_ID)).thenReturn(List.of(publisher, activeMember, leftMember));
        when(fixture.content.listTodoStates(TODO_ID)).thenReturn(List.of(activeState, leftState));
        when(fixture.groups.findUsersByIds(anyList())).thenReturn(List.of(user(MEMBER_ID), user(LEFT_MEMBER_ID)));
        when(fixture.access.displayName(any())).thenAnswer(invocation -> {
            UserPublicEntity user = invocation.getArgument(0);
            return user == null ? "已注销用户" : user.nickname;
        });

        TodoProgressView progress = fixture.service.progress(PUBLISHER_ID, TODO_ID);

        assertEquals(1, progress.recipient_count());
        assertEquals(1, progress.read_count());
        assertEquals(1, progress.completed_count());
        assertEquals(2, progress.members().size());
        TodoMemberStateView active = progress.members().stream()
                .filter(member -> member.user_id() == MEMBER_ID).findFirst().orElseThrow();
        TodoMemberStateView left = progress.members().stream()
                .filter(member -> member.user_id() == LEFT_MEMBER_ID).findFirst().orElseThrow();
        assertEquals("active", active.member_status());
        assertTrue(active.read());
        assertTrue(active.completed());
        assertTrue(active.can_complete());
        assertEquals("left", left.member_status());
        assertTrue(left.read());
        assertTrue(left.completed());
        assertFalse(left.can_complete());
    }

    @Test
    @SuppressWarnings("unchecked")
    void nudgeOnlyTargetsActiveRecipients() {
        Fixture fixture = fixture();
        GroupMemberEntity publisher = member(PUBLISHER_ID, "owner", "active");
        GroupMemberEntity activeMember = member(MEMBER_ID, "member", "active");
        GroupMemberEntity leftMember = member(LEFT_MEMBER_ID, "member", "left");
        GroupTodoStateEntity leftState = state(LEFT_MEMBER_ID, false, false, null);
        when(fixture.content.findTodo(TODO_ID)).thenReturn(fixture.todo);
        when(fixture.access.requireActiveMember(GROUP_ID, PUBLISHER_ID)).thenReturn(publisher);
        when(fixture.access.isManager(publisher)).thenReturn(true);
        when(fixture.content.listTodoAudience(TODO_ID)).thenReturn(List.of());
        when(fixture.groups.listAllMembers(GROUP_ID)).thenReturn(List.of(publisher, activeMember, leftMember));
        when(fixture.content.listTodoStates(TODO_ID)).thenReturn(List.of(leftState));
        when(fixture.groups.findUsersByIds(anyList())).thenReturn(List.of(user(MEMBER_ID), user(LEFT_MEMBER_ID)));
        when(fixture.access.displayName(any())).thenAnswer(invocation -> {
            UserPublicEntity user = invocation.getArgument(0);
            return user == null ? "已注销用户" : user.nickname;
        });
        when(fixture.access.requireGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.codec.decryptTodo(eq(GROUP_ID), eq(TODO_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupTodoValues("提交周报", null, null, null));
        when(fixture.codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));

        fixture.service.nudge(PUBLISHER_ID, TODO_ID, new TodoNudgeRequest("read"));

        verify(fixture.content).upsertTodoReadReminder(TODO_ID, MEMBER_ID);
        verify(fixture.content, never()).upsertTodoReadReminder(TODO_ID, LEFT_MEMBER_ID);
        ArgumentCaptor<Collection<Long>> recipients = ArgumentCaptor.forClass(Collection.class);
        verify(fixture.notifications).notifyUsers(recipients.capture(), eq(GROUP_ID), eq("group_todo_read_nudged"),
                eq("todo"), eq("21"), anyString(), anyString(), anyString());
        assertEquals(List.of(MEMBER_ID), List.copyOf(recipients.getValue()));
    }

    @Test
    void reAddingRemovedRecipientResetsReadButKeepsCompletionByDefault() {
        Fixture fixture = fixture();
        GroupMemberEntity publisher = member(PUBLISHER_ID, "owner", "active");
        GroupTodoEntity todo = fixture.todo;
        todo.audienceMode = "selected";
        when(fixture.content.lockTodo(TODO_ID)).thenReturn(todo);
        when(fixture.access.lockGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.access.requireManager(GROUP_ID, PUBLISHER_ID)).thenReturn(publisher);
        when(fixture.access.activeMemberIds(GROUP_ID)).thenReturn(List.of(PUBLISHER_ID, MEMBER_ID, LEFT_MEMBER_ID));
        when(fixture.access.requireGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.content.findTodo(TODO_ID)).thenReturn(todo);
        when(fixture.groups.findActiveMember(GROUP_ID, PUBLISHER_ID)).thenReturn(publisher);
        when(fixture.access.isManager(publisher)).thenReturn(true);
        when(fixture.codec.encryptTodo(eq(GROUP_ID), eq(TODO_ID), any())).thenReturn("cf1.test.todo");
        when(fixture.codec.decryptTodo(eq(GROUP_ID), eq(TODO_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupTodoValues("提交周报", null, null, null));
        when(fixture.codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));
        when(fixture.attachments.viewsForGroupTodo(TODO_ID)).thenReturn(List.of());
        when(fixture.access.activeMembers(GROUP_ID)).thenReturn(List.of(publisher));

        fixture.service.update(PUBLISHER_ID, TODO_ID,
                new com.chronocloud.chronoflow.org.model.GroupRequests.GroupTodoRequest(
                        "提交周报", OffsetDateTime.parse("2026-12-31T18:00:00+08:00"),
                        null, null, null, "selected", List.of(MEMBER_ID, LEFT_MEMBER_ID), null, false));

        verify(fixture.content).resetTodoReadsForUsers(TODO_ID, List.of(MEMBER_ID, LEFT_MEMBER_ID));
        verify(fixture.content, never()).resetTodoCompletionForUsers(anyLong(), anyList());
    }

    private Fixture fixture() {
        GroupMapper groups = mock(GroupMapper.class);
        GroupContentMapper content = mock(GroupContentMapper.class);
        GroupAccess access = mock(GroupAccess.class);
        GroupPayloadCodec codec = mock(GroupPayloadCodec.class);
        GroupNotificationService notifications = mock(GroupNotificationService.class);
        AttachmentService attachments = mock(AttachmentService.class);
        GroupTodoService service = new GroupTodoService(groups, content, access, codec, notifications, attachments);
        GroupEntity group = new GroupEntity();
        group.id = GROUP_ID;
        group.protectedPayload = "group-payload";
        GroupTodoEntity todo = new GroupTodoEntity();
        todo.id = TODO_ID;
        todo.groupId = GROUP_ID;
        todo.publisherId = PUBLISHER_ID;
        todo.dueAt = OffsetDateTime.now(ZoneOffset.UTC).plusDays(1);
        todo.audienceMode = "all";
        todo.protectedPayload = "todo-payload";
        when(access.requireGroup(GROUP_ID)).thenReturn(group);
        when(groups.findGroup(GROUP_ID)).thenReturn(group);
        when(codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));
        when(attachments.viewsForGroupTodos(anyList())).thenReturn(Map.of(TODO_ID, List.of()));
        return new Fixture(groups, content, access, codec, notifications, attachments, service, group, todo);
    }

    private static GroupMemberEntity member(long userId, String role, String status) {
        GroupMemberEntity member = new GroupMemberEntity();
        member.groupId = GROUP_ID;
        member.userId = userId;
        member.role = role;
        member.status = status;
        member.joinedAt = OffsetDateTime.now(ZoneOffset.UTC).minusDays(2);
        return member;
    }

    private static GroupTodoStateEntity state(long userId, boolean read, boolean completed, String feedbackPayload) {
        GroupTodoStateEntity state = new GroupTodoStateEntity();
        state.groupTodoId = TODO_ID;
        state.userId = userId;
        state.readAt = read ? OffsetDateTime.now(ZoneOffset.UTC).minusHours(1) : null;
        state.completed = completed;
        state.completedAt = completed ? OffsetDateTime.now(ZoneOffset.UTC).minusMinutes(30) : null;
        state.feedbackPayload = feedbackPayload;
        return state;
    }

    private static UserPublicEntity user(long userId) {
        UserPublicEntity user = new UserPublicEntity();
        user.id = userId;
        user.chronoflowNumber = "CF" + userId;
        user.nickname = "成员" + userId;
        return user;
    }

    private record Fixture(GroupMapper groups, GroupContentMapper content, GroupAccess access,
                           GroupPayloadCodec codec, GroupNotificationService notifications,
                           AttachmentService attachments, GroupTodoService service, GroupEntity group,
                           GroupTodoEntity todo) {}
}
