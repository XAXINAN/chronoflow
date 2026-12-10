package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

/** Item 55: administrator token version allocation mirrors the user implementation. */
class AdminTokenVersionsTest {
    @Test void invalidationAllocatesNextAdminVersionUnderAdvisoryLock() {
        var mapper = mock(AuthenticationMapper.class);
        var manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(mapper.adminTokenVersion(5)).thenReturn(0L, 1L);
        var versions = new AdminTokenVersions(mapper, manager);
        assertEquals(1L, versions.invalidateAll(5));
        assertEquals(2L, versions.invalidateAll(5));
        verify(mapper, times(2)).advisoryLock(-5L);
        verify(mapper).addAdminTokenVersion(eq(5L), eq(1L), any(OffsetDateTime.class));
        verify(mapper).addAdminTokenVersion(eq(5L), eq(2L), any(OffsetDateTime.class));
    }

    @Test void tenantInvalidationBumpsEveryBoundAdministrator() {
        var mapper = mock(AuthenticationMapper.class);
        var manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(mapper.adminIdsForTenant(9)).thenReturn(java.util.List.of(11L, 12L));
        when(mapper.adminTokenVersion(11)).thenReturn(0L);
        when(mapper.adminTokenVersion(12)).thenReturn(0L);
        var versions = new AdminTokenVersions(mapper, manager);
        assertEquals(2, versions.invalidateAllForTenant(9));
        verify(mapper).addAdminTokenVersion(eq(11L), eq(1L), any(OffsetDateTime.class));
        verify(mapper).addAdminTokenVersion(eq(12L), eq(1L), any(OffsetDateTime.class));
    }

    @Test void currentVersionComesFromTheSharedRevocationLedger() {
        var mapper = mock(AuthenticationMapper.class);
        when(mapper.adminTokenVersion(5)).thenReturn(3L);
        assertEquals(3L, new AdminTokenVersions(mapper, mock(PlatformTransactionManager.class)).currentVersion(5));
    }
}
