package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.chronocloud.chronoflow.org.mapper.GroupMapper;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushDeviceEntity;
import com.chronocloud.chronoflow.org.model.GroupEntities.PushPreferenceEntity;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class GroupPushServiceTest {
    private static final String FIRST_TOKEN = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
    private static final String SECOND_TOKEN = "ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]";

    @Test
    void springContextCreatesServiceFromPublicConstructor() {
        GroupMapper mapper = mock(GroupMapper.class);
        GroupPushTransport transport = mock(GroupPushTransport.class);
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean(GroupMapper.class, () -> mapper);
            context.registerBean(GroupPushTransport.class, () -> transport);
            context.register(GroupPushService.class);
            context.refresh();

            assertNotNull(context.getBean(GroupPushService.class));
        }
    }

    @Test
    void deliverRespectsGroupPreferenceAndBuildsGroupPayload() {
        GroupMapper mapper = mock(GroupMapper.class);
        RecordingTransport transport = new RecordingTransport();
        GroupPushService service = new GroupPushService(mapper, transport, true, Runnable::run);
        when(mapper.findPushPreference(9L, 1L)).thenReturn(null);
        when(mapper.findPushPreference(9L, 2L)).thenReturn(preference(false));
        when(mapper.listPushDevices(1L)).thenReturn(List.of(device(FIRST_TOKEN)));
        when(mapper.listPushDevices(2L)).thenReturn(List.of(device(SECOND_TOKEN)));

        service.deliver(List.of(
                request(101L, 1L),
                request(102L, 2L)));

        assertEquals(1, transport.messages.size());
        GroupPushTransport.Message message = transport.messages.getFirst();
        assertEquals(FIRST_TOKEN, message.token());
        assertEquals("group", message.data().get("source"));
        assertEquals(9L, message.data().get("groupId"));
        assertEquals(101L, message.data().get("notificationId"));
        assertEquals("group_event_created", message.data().get("kind"));
        assertEquals("event", message.data().get("referenceType"));
        assertEquals("21", message.data().get("referenceId"));
    }

    @Test
    void invalidTokensAreRemovedWithoutLeakingIntoDelivery() {
        GroupMapper mapper = mock(GroupMapper.class);
        RecordingTransport transport = new RecordingTransport();
        transport.invalid = List.of(FIRST_TOKEN);
        GroupPushService service = new GroupPushService(mapper, transport, true, Runnable::run);
        when(mapper.listPushDevices(1L)).thenReturn(List.of(device(FIRST_TOKEN)));

        service.deliver(List.of(request(101L, 1L)));

        verify(mapper).deletePushDeviceByTokenHash(GroupPushDeviceService.tokenHash(FIRST_TOKEN));
    }

    @Test
    void scheduleAfterCommitWaitsForTransactionCommit() {
        GroupMapper mapper = mock(GroupMapper.class);
        RecordingTransport transport = new RecordingTransport();
        GroupPushService service = new GroupPushService(mapper, transport, true, Runnable::run);
        when(mapper.listPushDevices(1L)).thenReturn(List.of(device(FIRST_TOKEN)));

        TransactionSynchronizationManager.initSynchronization();
        try {
            service.scheduleAfterCommit(List.of(request(101L, 1L)));
            assertTrue(transport.messages.isEmpty());
            List<TransactionSynchronization> synchronizations =
                    new ArrayList<>(TransactionSynchronizationManager.getSynchronizations());
            synchronizations.forEach(TransactionSynchronization::afterCommit);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }

        assertEquals(1, transport.messages.size());
    }

    private static GroupPushService.NotificationPush request(long notificationId, long userId) {
        return new GroupPushService.NotificationPush(
                notificationId,
                9L,
                userId,
                "group_event_created",
                "event",
                "21");
    }

    private static PushDeviceEntity device(String token) {
        PushDeviceEntity device = new PushDeviceEntity();
        device.userId = 1L;
        device.platform = "android";
        device.deviceToken = token;
        device.tokenHash = GroupPushDeviceService.tokenHash(token);
        return device;
    }

    private static PushPreferenceEntity preference(boolean enabled) {
        PushPreferenceEntity preference = new PushPreferenceEntity();
        preference.groupId = 9L;
        preference.userId = 2L;
        preference.pushEnabled = enabled;
        return preference;
    }

    private static final class RecordingTransport implements GroupPushTransport {
        private final List<Message> messages = new ArrayList<>();
        private List<String> invalid = List.of();

        @Override
        public List<String> send(List<Message> messages) {
            this.messages.addAll(messages);
            return invalid;
        }
    }
}
