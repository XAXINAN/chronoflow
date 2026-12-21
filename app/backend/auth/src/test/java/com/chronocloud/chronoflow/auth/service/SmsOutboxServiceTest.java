package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.auth.mapper.SmsOutboxMapper;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class SmsOutboxServiceTest {
    private final SmsOutboxMapper mapper = mock(SmsOutboxMapper.class);
    private final SmsDeliveryService sms = mock(SmsDeliveryService.class);
    private final VerificationChallengeService challenges = mock(VerificationChallengeService.class);
    private SmsOutboxService service;

    @BeforeEach
    void setUp() {
        when(challenges.digest(anyString())).thenReturn("subject-key");
        var contacts = mock(com.chronocloud.chronoflow.common.security.ContactData.class);
        when(contacts.encryptOutboxPhone(anyLong(), anyString())).thenAnswer(i -> "encrypted:" + i.getArgument(1));
        when(contacts.decryptOutboxPhone(anyLong(), anyString())).thenAnswer(i -> ((String) i.getArgument(1)).substring(10));
        service = new SmsOutboxService(mapper, sms, challenges, "test-secret", 3, 10, contacts);
    }

    @AfterEach
    void tearDown() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    void codeIsEncryptedAtRestAndOnlySentAfterCommit() {
        when(mapper.nextId()).thenReturn(7L);
        TransactionSynchronizationManager.initSynchronization(); // simulates an active business transaction without committing it
        service.schedule("personal-password", "subject", "13800000000", "654321");

        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(eq(7L), eq("personal-password"), eq("subject-key"), eq("encrypted:13800000000"), payload.capture());
        assertFalse(payload.getValue().contains("654321"), "one-time code must not be stored in plaintext");
        verify(sms, never()).send(anyString(), anyString());

        when(mapper.claim(7L)).thenReturn(List.of(new SmsOutboxMapper.Claimed("encrypted:13800000000", payload.getValue(), "subject-key", 1, true)));
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);

        verify(sms).send("13800000000", "654321");
        verify(mapper).markSent(7L);
    }

    @Test
    void providerFailureSchedulesRetryWithoutSendingAnotherCode() {
        when(mapper.nextId()).thenReturn(9L);
        service.schedule("personal-password", "subject", "13800000001", "111111");
        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(anyLong(), anyString(), anyString(), anyString(), payload.capture());
        when(mapper.claim(9L)).thenReturn(List.of(new SmsOutboxMapper.Claimed("encrypted:13800000001", payload.getValue(), "subject-key", 2, true)));
        doThrow(new IllegalStateException("provider timeout")).when(sms).send(anyString(), anyString());

        assertFalse(service.deliver(9L));

        verify(mapper).markPending(eq(9L), any(), eq("IllegalStateException"));
        verify(mapper, never()).markFailed(anyLong(), anyString());
        verify(mapper, never()).deleteChallenge(anyString());
    }

    @Test
    void permanentFailureCompensatesChallengeAndSendCooldown() {
        when(mapper.nextId()).thenReturn(12L);
        service.schedule("personal-password", "subject", "13800000002", "222222");
        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(anyLong(), anyString(), anyString(), anyString(), payload.capture());
        when(mapper.claim(12L)).thenReturn(List.of(new SmsOutboxMapper.Claimed("encrypted:13800000002", payload.getValue(), "subject-key", 3, true)));
        doThrow(new IllegalStateException("provider rejected")).when(sms).send(anyString(), anyString());

        assertFalse(service.deliver(12L));

        verify(mapper).markFailed(eq(12L), eq("IllegalStateException"));
        verify(mapper).deleteChallenge("subject-key");
        verify(mapper).deleteSends("subject-key");
        verify(mapper, never()).markPending(anyLong(), any(), anyString());
    }

    @Test
    void deliveryIsClaimedAtomicallySoConcurrentDispatchersSendOnce() {
        when(mapper.nextId()).thenReturn(21L);
        service.schedule("personal-password", "subject", "13800000003", "333333");
        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(anyLong(), anyString(), anyString(), anyString(), payload.capture());
        when(mapper.claim(21L))
                .thenReturn(List.of(new SmsOutboxMapper.Claimed("encrypted:13800000003", payload.getValue(), "subject-key", 1, true)))
                .thenReturn(List.of());

        assertTrue(service.deliver(21L));
        assertFalse(service.deliver(21L));
        verify(sms, times(1)).send("13800000003", "333333");
    }

    @Test
    void retryTaskRequeuesStaleSendingRowsBeforeDelivering() {
        service.retryPending();
        verify(mapper).requeueStale();
        verify(mapper).dueIds(anyInt());
    }
}
