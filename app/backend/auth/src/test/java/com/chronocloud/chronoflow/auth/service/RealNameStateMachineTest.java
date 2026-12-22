package com.chronocloud.chronoflow.auth.service;

import com.chronocloud.chronoflow.common.error.ApiException;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.RealNameMapper;
import com.chronocloud.chronoflow.auth.model.RealNameRequest;
import com.chronocloud.chronoflow.auth.model.RealNameResponses.ResultResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;


/** Item 15: the provider is not called while the user row is locked. */
class RealNameStateMachineTest {
    private final RealNameMapper mapper = mock(RealNameMapper.class);
    private final RealNameSupport data = mock(RealNameSupport.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private RealNameService service;

    @BeforeEach void setUp() throws Exception {
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(data.configured()).thenReturn(true);
        when(data.encrypt(anyString())).thenReturn("encrypted");
        when(data.identityFingerprint(anyString())).thenReturn("fingerprint");
        service = new RealNameService(mapper, data, new ObjectMapper(), manager);
    }

    @Test void verifiedResultNeedsNoProviderAndNoUserLock() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification("certify", true, OffsetDateTime.now()));
        ResultResponse result = service.result(7);
        assertEquals("verified", result.status());
        assertEquals(true, result.verified());
        verify(data, never()).configured();
        verify(mapper, never()).lockUser(anyLong());
    }

    @Test void freshReservationBlocksConcurrentStartBeforeProviderCall() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification(
                null, false, OffsetDateTime.now().minusSeconds(30)));
        var exception = assertThrows(ApiException.class, () -> service.start(7,
                new RealNameRequest("张三", "11010519491231002X", Map.of("device", "test"))));
        assertEquals(ApiException.Kind.CONFLICT, exception.kind());
        verify(mapper, never()).beginPending(anyLong());
    }

    @Test void staleReservationIsReportedAsUnverifiedAndCanBeRetried() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification(
                null, false, OffsetDateTime.now().minusMinutes(10)));
        ResultResponse result = service.result(7);
        assertEquals("unverified", result.status());
        verify(data, never()).configured();
    }

    @Test void pendingReservationIsReportedAsPending() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification(
                null, false, OffsetDateTime.now().minusSeconds(10)));
        ResultResponse result = service.result(7);
        assertEquals("pending", result.status());
        assertEquals(false, result.verified());
        verify(mapper, never()).lockUser(anyLong());
    }

    @Test void alreadyVerifiedStartIsRejectedWithoutProviderCall() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification("certify", true, OffsetDateTime.now()));
        var exception = assertThrows(ApiException.class, () -> service.start(7,
                new RealNameRequest("张三", "11010519491231002X", Map.of("device", "test"))));
        assertEquals(ApiException.Kind.CONFLICT, exception.kind());
        verify(mapper, never()).beginPending(anyLong());
    }
    @Test void aNewStartReplacesAnUnfinishedAttempt() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification("old", false, OffsetDateTime.now()));
        assertThrows(ApiException.class, () -> service.start(7,
                new RealNameRequest("张三", "11010519491231002X", Map.of("device", "test"))));
        verify(mapper).beginPending(7);
    }
}
