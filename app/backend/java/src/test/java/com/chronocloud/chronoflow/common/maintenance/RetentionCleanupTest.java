package com.chronocloud.chronoflow.common.maintenance;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

class RetentionCleanupTest {
    @Test void disabledCleanupDoesNotTouchTheDatabase() {
        var jdbc = mock(JdbcTemplate.class);
        var cleanup = new RetentionCleanup(jdbc);
        cleanup.clean();
        verifyNoInteractions(jdbc);
    }

    @Test void enabledCleanupUsesBoundedDeletesForOperationalTables() {
        var jdbc = mock(JdbcTemplate.class);
        when(jdbc.update(anyString(), any(Object[].class))).thenReturn(0);
        var cleanup = new RetentionCleanup(jdbc);
        ReflectionTestUtils.setField(cleanup, "enabled", true);
        ReflectionTestUtils.setField(cleanup, "batchSize", 500);
        cleanup.clean();
        verify(jdbc, times(6)).update(anyString(), any(Object[].class));
    }
}
