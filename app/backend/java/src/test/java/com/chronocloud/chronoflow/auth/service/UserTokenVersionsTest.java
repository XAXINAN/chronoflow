package com.chronocloud.chronoflow.auth.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.auth.mapper.AuthenticationMapper;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

/** Items 55/59: account token version allocation is monotonic and serialized. */
class UserTokenVersionsTest {
    @Test void invalidationAllocatesNextVersionUnderAdvisoryLock() {
        var mapper = mock(AuthenticationMapper.class);
        var manager = mock(PlatformTransactionManager.class);
        when(manager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        when(mapper.userTokenVersion(7)).thenReturn(0L, 1L);
        var versions = new UserTokenVersions(mapper, manager);
        assertEquals(1L, versions.invalidateAll(7));
        assertEquals(2L, versions.invalidateAll(7));
        verify(mapper, times(2)).advisoryLock(7);
        verify(mapper).addTokenVersion(eq(7L), eq(1L), any(OffsetDateTime.class));
        verify(mapper).addTokenVersion(eq(7L), eq(2L), any(OffsetDateTime.class));
    }

    @Test void currentVersionComesFromTheSharedRevocationLedger() {
        var mapper = mock(AuthenticationMapper.class);
        when(mapper.userTokenVersion(9)).thenReturn(4L);
        assertEquals(4L, new UserTokenVersions(mapper, mock(PlatformTransactionManager.class)).currentVersion(9));
    }
}
