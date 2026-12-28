package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import java.util.Collection;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class GroupNotificationServiceTest {
    @Test
    @SuppressWarnings("unchecked")
    void onlyNewlyInsertedNotificationsAreQueuedForPush() {
        GroupMapper mapper = mock(GroupMapper.class);
        GroupPayloadCodec codec = mock(GroupPayloadCodec.class);
        GroupPushService pushService = mock(GroupPushService.class);
        when(mapper.nextNotificationId()).thenReturn(101L, 102L);
        when(mapper.insertNotification(any())).thenReturn(1, 0);
        when(codec.encryptNotification(anyLong(), anyLong(), any())).thenReturn("cf1.test.payload");

        GroupNotificationService service = new GroupNotificationService(mapper, codec, pushService);
        service.notifyUsers(List.of(1L, 1L, 2L), 9L, "group_todo_created", "todo", "31",
                "新群待办", "「研发组」发布了新的群待办。", "dedupe");

        ArgumentCaptor<Collection<GroupPushService.NotificationPush>> captor =
                ArgumentCaptor.forClass(Collection.class);
        verify(pushService).scheduleAfterCommit(captor.capture());
        Collection<GroupPushService.NotificationPush> queued = captor.getValue();
        assertEquals(1, queued.size());
        GroupPushService.NotificationPush push = queued.iterator().next();
        assertEquals(101L, push.notificationId());
        assertEquals(9L, push.groupId());
        assertEquals(1L, push.userId());
        assertEquals("todo", push.referenceType());
        assertEquals("31", push.referenceId());
    }

    @Test
    @SuppressWarnings("unchecked")
    void noPushIsQueuedWhenDedupeSkipsEveryRecipient() {
        GroupMapper mapper = mock(GroupMapper.class);
        GroupPayloadCodec codec = mock(GroupPayloadCodec.class);
        GroupPushService pushService = mock(GroupPushService.class);
        when(mapper.nextNotificationId()).thenReturn(101L);
        when(mapper.insertNotification(any())).thenReturn(0);
        when(codec.encryptNotification(anyLong(), anyLong(), any())).thenReturn("cf1.test.payload");

        new GroupNotificationService(mapper, codec, pushService)
                .notifyUsers(List.of(1L), 9L, "group_todo_created", "todo", "31",
                        "新群待办", "「研发组」发布了新的群待办。", "dedupe");

        ArgumentCaptor<Collection<GroupPushService.NotificationPush>> captor =
                ArgumentCaptor.forClass(Collection.class);
        verify(pushService).scheduleAfterCommit(captor.capture());
        assertTrue(captor.getValue().isEmpty());
    }
}
