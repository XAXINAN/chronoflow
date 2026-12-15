package com.chronocloud.chronoflow.department.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.service.SmsDeliveryService;
import com.chronocloud.chronoflow.auth.service.VerificationChallengeService;
import com.chronocloud.chronoflow.department.mapper.SmsOutboxMapper;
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
        service = new SmsOutboxService(mapper, sms, challenges, "test-secret", 3, 10);
    }

    @AfterEach
    void tearDown() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) TransactionSynchronizationManager.clearSynchronization();
    }

    @Test
    void codeIsEncryptedAtRestAndOnlySentAfterCommit() {
        when(mapper.insert(any(), anyString(), eq("subject-key"), eq("13800000000"), anyString())).thenReturn(7L);
        TransactionSynchronizationManager.initSynchronization(); // simulates an active business transaction without committing it
        service.schedule(11L, "department-login", "subject", "13800000000", "654321");

        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(eq(11L), eq("department-login"), eq("subject-key"), eq("13800000000"), payload.capture());
        assertFalse(payload.getValue().contains("654321"), "one-time code must not be stored in plaintext");
        verify(sms, never()).send(anyString(), anyString());

        when(mapper.claim(7L)).thenReturn(List.of(new SmsOutboxMapper.Claimed("13800000000", payload.getValue(), "subject-key", 1)));
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);

        verify(sms).send("13800000000", "654321");
        verify(mapper).markSent(7L);
    }

    @Test
    void providerFailureSchedulesRetryWithoutSendingAnotherCode() {
        when(mapper.insert(any(), anyString(), anyString(), anyString(), anyString())).thenReturn(9L);
        service.schedule(null, "department-unbind", "subject", "13800000001", "111111");
        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(any(), anyString(), anyString(), anyString(), payload.capture());
        when(mapper.claim(9L)).thenReturn(List.of(new SmsOutboxMapper.Claimed("13800000001", payload.getValue(), "subject-key", 2)));
        doThrow(new IllegalStateException("provider timeout")).when(sms).send(anyString(), anyString());

        assertFalse(service.deliver(9L));

        verify(mapper).markPending(eq(9L), any(), contains("provider timeout"));
        verify(mapper, never()).markFailed(anyLong(), anyString());
        verify(mapper, never()).deleteChallenge(anyString());
    }

    @Test
    void permanentFailureCompensatesChallengeAndSendCooldown() {
        when(mapper.insert(any(), anyString(), anyString(), anyString(), anyString())).thenReturn(12L);
        service.schedule(null, "department-transfer", "subject", "13800000002", "222222");
        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(any(), anyString(), anyString(), anyString(), payload.capture());
        when(mapper.claim(12L)).thenReturn(List.of(new SmsOutboxMapper.Claimed("13800000002", payload.getValue(), "subject-key", 3)));
        doThrow(new IllegalStateException("provider rejected")).when(sms).send(anyString(), anyString());

        assertFalse(service.deliver(12L));

        verify(mapper).markFailed(eq(12L), contains("provider rejected"));
        verify(mapper).deleteChallenge("subject-key");
        verify(mapper).deleteSends("subject-key");
        verify(mapper, never()).markPending(anyLong(), any(), anyString());
    }

    @Test
    void deliveryIsClaimedAtomicallySoConcurrentDispatchersSendOnce() {
        when(mapper.insert(any(), anyString(), anyString(), anyString(), anyString())).thenReturn(21L);
        service.schedule(null, "personal-password", "subject", "13800000003", "333333");
        ArgumentCaptor<String> payload = ArgumentCaptor.forClass(String.class);
        verify(mapper).insert(any(), anyString(), anyString(), anyString(), payload.capture());
        when(mapper.claim(21L))
                .thenReturn(List.of(new SmsOutboxMapper.Claimed("13800000003", payload.getValue(), "subject-key", 1)))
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
