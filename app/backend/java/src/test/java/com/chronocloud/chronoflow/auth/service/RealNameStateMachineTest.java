package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.RealNameMapper;
import com.chronocloud.chronoflow.auth.model.RealNameRequest;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.OffsetDateTime;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.web.server.ResponseStatusException;

/** Item 15: the provider is not called while the user row is locked. */
class RealNameStateMachineTest {
    private final RealNameMapper mapper = mock(RealNameMapper.class);
    private final ProfileDataService data = mock(ProfileDataService.class);
    private final PlatformTransactionManager manager = mock(PlatformTransactionManager.class);
    private RealNameService service;

    @BeforeEach void setUp() throws Exception {
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(data.realNameConfigured()).thenReturn(true);
        when(data.encrypt(anyString())).thenReturn("encrypted");
        when(data.identityFingerprint(anyString())).thenReturn("fingerprint");
        service = new RealNameService(mapper, data, new ObjectMapper(), manager);
    }

    @Test void verifiedResultNeedsNoProviderAndNoUserLock() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification("certify", true, OffsetDateTime.now()));
        Map<String, Object> result = service.result(7);
        assertEquals("verified", result.get("status"));
        assertEquals(true, result.get("verified"));
        verify(data, never()).realNameConfigured();
        verify(mapper, never()).lockUser(anyLong());
    }

    @Test void freshReservationBlocksConcurrentStartBeforeProviderCall() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification(
                null, false, OffsetDateTime.now().minusSeconds(30)));
        var exception = assertThrows(ResponseStatusException.class, () -> service.start(7,
                new RealNameRequest("张三", "11010519491231002X", Map.of("device", "test"))));
        assertEquals(409, exception.getStatusCode().value());
        verify(mapper, never()).beginPending(anyLong());
    }

    @Test void staleReservationIsReportedAsUnverifiedAndCanBeRetried() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification(
                null, false, OffsetDateTime.now().minusMinutes(10)));
        Map<String, Object> result = service.result(7);
        assertEquals("unverified", result.get("status"));
        verify(data, never()).realNameConfigured();
    }

    @Test void pendingReservationIsReportedAsPending() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification(
                null, false, OffsetDateTime.now().minusSeconds(10)));
        Map<String, Object> result = service.result(7);
        assertEquals("pending", result.get("status"));
        assertEquals(false, result.get("verified"));
        verify(mapper, never()).lockUser(anyLong());
    }

    @Test void alreadyVerifiedStartIsRejectedWithoutProviderCall() {
        when(mapper.verification(7)).thenReturn(new RealNameMapper.Verification("certify", true, OffsetDateTime.now()));
        var exception = assertThrows(ResponseStatusException.class, () -> service.start(7,
                new RealNameRequest("张三", "11010519491231002X", Map.of("device", "test"))));
        assertEquals(409, exception.getStatusCode().value());
        verify(mapper, never()).beginPending(anyLong());
    }
}
