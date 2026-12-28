package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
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
import com.chronocloud.chronoflow.attachment.service.AttachmentViews;
import com.chronocloud.chronoflow.common.error.ApiException;
import com.chronocloud.chronoflow.common.pagination.Pagination;
import com.chronocloud.chronoflow.org.mapper.GroupContentMapper;
import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupEventReadEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.GroupMemberEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.UserPublicEntity;
import com.chronocloud.chronoflow.org.model.GroupRequests.EventReminderRequest;
import com.chronocloud.chronoflow.org.model.GroupRequests.GroupEventRequest;
import com.chronocloud.chronoflow.org.model.GroupResponses.EventReadMemberView;
import com.chronocloud.chronoflow.org.model.GroupResponses.EventReadStatusView;
import com.chronocloud.chronoflow.org.model.GroupResponses.GroupEventView;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class GroupEventServiceTest {
    private static final long GROUP_ID = 7L;
    private static final long EVENT_ID = 11L;
    private static final long PUBLISHER_ID = 1L;
    private static final long MEMBER_ID = 2L;
    private static final long LEFT_MEMBER_ID = 3L;

    @Test
    void recurringEventRestoresOriginalOffsetForExpansionAndOccurrenceDates() {
        Fixture fixture = fixture();
        GroupEventEntity event = recurringEvent();
        event.startAt = OffsetDateTime.parse("2025-12-31T16:30:00Z");
        event.endAt = OffsetDateTime.parse("2025-12-31T17:30:00Z");
        event.recurrence = "{\"interval\":1,\"unit\":\"day\",\"end_type\":\"count\",\"end_value\":3,\"anchor_offset\":\"+08:00\"}";
        groupEvents(fixture, event);

        Pagination.PageResult<GroupEventView> page = fixture.service.list(MEMBER_ID, GROUP_ID,
                OffsetDateTime.parse("2026-01-01T00:00:00+08:00"),
                OffsetDateTime.parse("2026-01-10T00:00:00+08:00"), 50, 0);

        assertEquals(3, page.items().size());
        assertEquals(LocalDate.of(2026, 1, 1), page.items().get(0).occurrence_date());
        assertEquals(OffsetDateTime.parse("2026-01-01T00:30:00+08:00"), page.items().get(0).start_at());
        assertEquals(LocalDate.of(2026, 1, 2), page.items().get(1).occurrence_date());
        assertEquals(LocalDate.of(2026, 1, 3), page.items().get(2).occurrence_date());
        assertFalse(page.items().get(0).my_reminder_enabled());
        assertNull(page.items().get(0).my_reminder_minutes());
    }

    @Test
    void deleteFollowingRejectsDateThatIsNotAnOccurrence() {
        Fixture fixture = fixture();
        GroupEventEntity event = recurringEvent();
        GroupMemberEntity manager = member(PUBLISHER_ID, "owner");
        when(fixture.content.lockEvent(EVENT_ID)).thenReturn(event);
        when(fixture.access.lockGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.access.requireManager(GROUP_ID, PUBLISHER_ID)).thenReturn(manager);

        ApiException error = assertThrows(ApiException.class,
                () -> fixture.service.delete(PUBLISHER_ID, EVENT_ID, "following", LocalDate.of(2026, 1, 2)));

        assertEquals(ApiException.Kind.NOT_FOUND, error.kind());
        verify(fixture.content, never()).updateEvent(any());
    }

    @Test
    void updateSeriesClearsOccurrenceReminders() {
        Fixture fixture = fixture();
        GroupEventEntity event = recurringEvent();
        GroupMemberEntity manager = member(PUBLISHER_ID, "owner");
        when(fixture.content.lockEvent(EVENT_ID)).thenReturn(event);
        when(fixture.access.lockGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.access.requireManager(GROUP_ID, PUBLISHER_ID)).thenReturn(manager);
        when(fixture.content.findEvent(EVENT_ID)).thenReturn(event);
        when(fixture.access.activeMemberIds(GROUP_ID)).thenReturn(List.of(PUBLISHER_ID));
        when(fixture.access.activeMembers(GROUP_ID)).thenReturn(List.of(manager));
        when(fixture.access.requireGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.groups.findActiveMember(GROUP_ID, PUBLISHER_ID)).thenReturn(manager);
        when(fixture.access.isManager(manager)).thenReturn(true);
        when(fixture.codec.encryptEvent(eq(GROUP_ID), eq(EVENT_ID), any()))
                .thenReturn("cf1.test.event");
        when(fixture.codec.decryptEvent(eq(GROUP_ID), eq(EVENT_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupEventValues("更新后的日程", null, null, null, null, null));
        when(fixture.codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));
        when(fixture.attachments.viewsForGroupEvent(EVENT_ID)).thenReturn(AttachmentViews.GroupEventAttachmentSet.EMPTY);

        GroupEventRequest request = new GroupEventRequest("更新后的日程",
                OffsetDateTime.parse("2026-02-01T09:00:00+08:00"),
                OffsetDateTime.parse("2026-02-01T10:00:00+08:00"),
                null, null, null, null, null, null, 10, "all", List.of(), null);

        fixture.service.update(PUBLISHER_ID, EVENT_ID, request, "series", null);

        verify(fixture.content).clearEventReminders(EVENT_ID);
    }

    @Test
    void setReminderRejectsEnabledStateWithoutAnyMinutes() {
        Fixture fixture = fixture();
        GroupEventEntity event = recurringEvent();
        event.recurrence = null;
        event.startAt = OffsetDateTime.parse("2026-01-01T09:00:00+08:00");
        event.endAt = OffsetDateTime.parse("2026-01-01T10:00:00+08:00");
        GroupMemberEntity viewer = member(MEMBER_ID, "member");
        when(fixture.content.findEvent(EVENT_ID)).thenReturn(event);
        when(fixture.access.requireActiveMember(GROUP_ID, MEMBER_ID)).thenReturn(viewer);
        when(fixture.groups.findActiveMember(GROUP_ID, MEMBER_ID)).thenReturn(viewer);
        when(fixture.content.listEventAudience(EVENT_ID)).thenReturn(List.of());

        ApiException error = assertThrows(ApiException.class, () -> fixture.service.setReminder(
                MEMBER_ID, EVENT_ID, new EventReminderRequest(LocalDate.of(2026, 1, 1), null, true)));

        assertEquals(ApiException.Kind.UNPROCESSABLE, error.kind());
        verify(fixture.content, never()).upsertReminder(anyLong(), any(LocalDate.class), anyLong(), any(), eq(true));
    }

    @Test
    void readStatusKeepsInactiveHistoryButCountsOnlyActiveRecipients() {
        Fixture fixture = fixture();
        GroupEventEntity event = recurringEvent();
        event.recurrence = null;
        event.startAt = OffsetDateTime.parse("2026-01-01T09:00:00+08:00");
        event.endAt = OffsetDateTime.parse("2026-01-01T10:00:00+08:00");
        GroupMemberEntity manager = member(PUBLISHER_ID, "owner");
        GroupMemberEntity activeMember = member(MEMBER_ID, "member");
        GroupMemberEntity leftMember = member(LEFT_MEMBER_ID, "member");
        leftMember.status = "left";
        when(fixture.content.findEvent(EVENT_ID)).thenReturn(event);
        when(fixture.access.requireActiveMember(GROUP_ID, PUBLISHER_ID)).thenReturn(manager);
        when(fixture.access.isManager(manager)).thenReturn(true);
        when(fixture.content.listEventAudience(EVENT_ID)).thenReturn(List.of());
        when(fixture.groups.listAllMembers(GROUP_ID)).thenReturn(List.of(manager, activeMember, leftMember));
        when(fixture.content.listReadHistory(EVENT_ID, LocalDate.of(2026, 1, 1)))
                .thenReturn(List.of(read(EVENT_ID, MEMBER_ID, OffsetDateTime.now(ZoneOffset.UTC), null),
                        read(EVENT_ID, LEFT_MEMBER_ID, OffsetDateTime.now(ZoneOffset.UTC).minusDays(1), OffsetDateTime.now(ZoneOffset.UTC))));
        when(fixture.content.listEventNudges(EVENT_ID, LocalDate.of(2026, 1, 1))).thenReturn(List.of());
        when(fixture.groups.findUsersByIds(anyList())).thenReturn(List.of(user(MEMBER_ID), user(LEFT_MEMBER_ID)));
        when(fixture.access.displayName(any())).thenAnswer(invocation -> {
            UserPublicEntity user = invocation.getArgument(0);
            return user == null ? "已注销用户" : user.nickname;
        });

        EventReadStatusView status = fixture.service.readStatus(PUBLISHER_ID, EVENT_ID, LocalDate.of(2026, 1, 1));

        assertEquals(1, status.read_count());
        assertEquals(0, status.unread_count());
        assertEquals(2, status.members().size());
        EventReadMemberView activeView = status.members().stream()
                .filter(member -> member.user_id() == MEMBER_ID).findFirst().orElseThrow();
        EventReadMemberView leftView = status.members().stream()
                .filter(member -> member.user_id() == LEFT_MEMBER_ID).findFirst().orElseThrow();
        assertTrue(activeView.read());
        assertEquals("active", activeView.member_status());
        assertFalse(leftView.read());
        assertEquals("left", leftView.member_status());
        assertEquals(1, leftView.read_history().size());
    }

    @Test
    @SuppressWarnings("unchecked")
    void nudgeOnlyTargetsActiveUnreadMembers() {
        Fixture fixture = fixture();
        GroupEventEntity event = recurringEvent();
        event.recurrence = null;
        event.startAt = OffsetDateTime.parse("2026-01-01T09:00:00+08:00");
        event.endAt = OffsetDateTime.parse("2026-01-01T10:00:00+08:00");
        GroupMemberEntity publisher = member(PUBLISHER_ID, "owner");
        GroupMemberEntity activeMember = member(MEMBER_ID, "member");
        GroupMemberEntity leftMember = member(LEFT_MEMBER_ID, "member");
        leftMember.status = "left";
        when(fixture.content.findEvent(EVENT_ID)).thenReturn(event);
        when(fixture.access.requireActiveMember(GROUP_ID, PUBLISHER_ID)).thenReturn(publisher);
        when(fixture.access.requireGroup(GROUP_ID)).thenReturn(fixture.group);
        when(fixture.content.listEventAudience(EVENT_ID)).thenReturn(List.of());
        when(fixture.groups.listAllMembers(GROUP_ID)).thenReturn(List.of(publisher, activeMember, leftMember));
        when(fixture.content.listReadHistory(EVENT_ID, LocalDate.of(2026, 1, 1)))
                .thenReturn(List.of(read(EVENT_ID, LEFT_MEMBER_ID, OffsetDateTime.now(ZoneOffset.UTC), OffsetDateTime.now(ZoneOffset.UTC))));
        when(fixture.content.listEventNudges(EVENT_ID, LocalDate.of(2026, 1, 1))).thenReturn(List.of());
        when(fixture.groups.findUsersByIds(anyList())).thenReturn(List.of(user(MEMBER_ID), user(LEFT_MEMBER_ID)));
        when(fixture.access.displayName(any())).thenAnswer(invocation -> {
            UserPublicEntity user = invocation.getArgument(0);
            return user == null ? "已注销用户" : user.nickname;
        });
        when(fixture.codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));
        when(fixture.codec.decryptEvent(eq(GROUP_ID), eq(EVENT_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupEventValues("早会", null, null, null, null, null));

        fixture.service.nudge(PUBLISHER_ID, EVENT_ID, LocalDate.of(2026, 1, 1));

        verify(fixture.content).upsertEventNudge(EVENT_ID, LocalDate.of(2026, 1, 1), MEMBER_ID);
        verify(fixture.content, never()).upsertEventNudge(EVENT_ID, LocalDate.of(2026, 1, 1), LEFT_MEMBER_ID);
        ArgumentCaptor<Collection<Long>> recipients = ArgumentCaptor.forClass(Collection.class);
        verify(fixture.notifications).notifyUsers(recipients.capture(), eq(GROUP_ID), eq("group_event_nudged"),
                eq("event"), eq("11:2026-01-01"), anyString(), anyString(), anyString());
        assertEquals(List.of(MEMBER_ID), List.copyOf(recipients.getValue()));
    }

    private Fixture fixture() {
        GroupMapper groups = mock(GroupMapper.class);
        GroupContentMapper content = mock(GroupContentMapper.class);
        GroupAccess access = mock(GroupAccess.class);
        GroupPayloadCodec codec = mock(GroupPayloadCodec.class);
        GroupNotificationService notifications = mock(GroupNotificationService.class);
        AttachmentService attachments = mock(AttachmentService.class);
        ObjectMapper json = new ObjectMapper();
        GroupEventService service = new GroupEventService(groups, content, access, codec, notifications, attachments, json);
        GroupEntity group = new GroupEntity();
        group.id = GROUP_ID;
        group.protectedPayload = "group-payload";
        when(access.requireGroup(GROUP_ID)).thenReturn(group);
        when(groups.findGroup(GROUP_ID)).thenReturn(group);
        when(codec.decryptGroup(eq(GROUP_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupValues("研发组", null));
        when(attachments.viewsForGroupEvents(anyList())).thenReturn(Map.of(EVENT_ID,
                AttachmentViews.GroupEventAttachmentSet.EMPTY));
        return new Fixture(groups, content, access, codec, notifications, attachments, service, group);
    }

    private GroupEventEntity recurringEvent() {
        GroupEventEntity event = new GroupEventEntity();
        event.id = EVENT_ID;
        event.groupId = GROUP_ID;
        event.publisherId = PUBLISHER_ID;
        event.startAt = OffsetDateTime.parse("2026-01-01T09:00:00+08:00");
        event.endAt = OffsetDateTime.parse("2026-01-01T10:00:00+08:00");
        event.recurrence = "{\"interval\":1,\"unit\":\"week\",\"end_type\":\"count\",\"end_value\":4,\"anchor_offset\":\"+08:00\"}";
        event.defaultReminderMinutes = null;
        event.audienceMode = "all";
        event.protectedPayload = "event-payload";
        return event;
    }

    private void groupEvents(Fixture fixture, GroupEventEntity event) {
        when(fixture.content.listVisibleEventsForFeed(MEMBER_ID, GROUP_ID)).thenReturn(List.of(event));
        when(fixture.access.requireActiveMember(GROUP_ID, MEMBER_ID)).thenReturn(member(MEMBER_ID, "member"));
        when(fixture.groups.findActiveMember(GROUP_ID, MEMBER_ID)).thenReturn(member(MEMBER_ID, "member"));
        when(fixture.content.listEventAudience(EVENT_ID)).thenReturn(List.of());
        when(fixture.content.listEventExceptions(EVENT_ID)).thenReturn(List.of());
        when(fixture.content.listRemindersForUser(EVENT_ID, MEMBER_ID)).thenReturn(List.of());
        when(fixture.codec.decryptEvent(eq(GROUP_ID), eq(EVENT_ID), anyString()))
                .thenReturn(new GroupPayloadCodec.GroupEventValues("早会", null, null, null, null, null));
    }

    private static GroupMemberEntity member(long userId, String role) {
        GroupMemberEntity member = new GroupMemberEntity();
        member.groupId = GROUP_ID;
        member.userId = userId;
        member.role = role;
        member.status = "active";
        return member;
    }

    private static GroupEventReadEntity read(long eventId, long userId, OffsetDateTime readAt, OffsetDateTime invalidatedAt) {
        GroupEventReadEntity row = new GroupEventReadEntity();
        row.groupEventId = eventId;
        row.occurrenceDate = LocalDate.of(2026, 1, 1);
        row.userId = userId;
        row.readAt = readAt;
        row.invalidatedAt = invalidatedAt;
        return row;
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
                           AttachmentService attachments, GroupEventService service, GroupEntity group) {}
}
