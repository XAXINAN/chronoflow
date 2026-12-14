package com.chronocloud.chronoflow.department.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.chronocloud.chronoflow.department.mapper.RetentionMapper;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class RetentionServiceTest {
    private final RetentionMapper mapper = mock(RetentionMapper.class);
    private static final OffsetDateTime REFERENCE = OffsetDateTime.of(2026, 12, 10, 12, 0, 0, 0, ZoneOffset.UTC);

    @Test
    void disabledRetentionNeverTouchesTheDatabase() {
        var service = new RetentionService(mapper, false, 24, 24, 12, 500);
        assertEquals(0, service.purgeOnce(REFERENCE).get("feedback"));
        assertEquals(0, service.purgeOnce(REFERENCE).get("department_audits"));
        assertEquals(0, service.purgeOnce(REFERENCE).get("platform_audits"));
        service.purgeExpiredRecords();
        verifyNoInteractions(mapper);
    }

    @Test
    void enabledRetentionDeletesInBatchesUntilEmpty() {
        when(mapper.deleteFeedbackBefore(any(), eq(2))).thenReturn(2, 2, 1, 0);
        when(mapper.deleteAuditsBefore(any(), eq(2))).thenReturn(2, 0);
        when(mapper.deletePlatformAuditsBefore(any(), eq(2))).thenReturn(2, 2, 1, 0);
        var service = new RetentionService(mapper, true, 24, 24, 12, 2);

        var deleted = service.purgeOnce(REFERENCE);

        assertEquals(5, deleted.get("feedback"));
        assertEquals(2, deleted.get("department_audits"));
        assertEquals(5, deleted.get("platform_audits"));
        verify(mapper, times(3)).deleteFeedbackBefore(eq(REFERENCE.minusMonths(24)), eq(2));
        verify(mapper, times(2)).deleteAuditsBefore(eq(REFERENCE.minusMonths(24)), eq(2));
        verify(mapper, times(3)).deletePlatformAuditsBefore(eq(REFERENCE.minusMonths(12)), eq(2));
    }

    @Test
    void monthsAreConfigurablePerTable() {
        when(mapper.deleteFeedbackBefore(any(), anyInt())).thenReturn(0);
        when(mapper.deleteAuditsBefore(any(), anyInt())).thenReturn(0);
        when(mapper.deletePlatformAuditsBefore(any(), anyInt())).thenReturn(0);
        var service = new RetentionService(mapper, true, 6, 12, 18, 100);

        service.purgeOnce(REFERENCE);

        verify(mapper).deleteFeedbackBefore(eq(REFERENCE.minusMonths(6)), eq(100));
        verify(mapper).deleteAuditsBefore(eq(REFERENCE.minusMonths(24)), eq(100));
        verify(mapper).deletePlatformAuditsBefore(eq(REFERENCE.minusMonths(18)), eq(100));
    }

    @Test
    void invalidConfigurationIsClampedInsteadOfDeletingEverything() {
        when(mapper.deleteFeedbackBefore(any(), anyInt())).thenReturn(0);
        when(mapper.deleteAuditsBefore(any(), anyInt())).thenReturn(0);
        when(mapper.deletePlatformAuditsBefore(any(), anyInt())).thenReturn(0);
        var service = new RetentionService(mapper, true, 0, -4, 0, 0);

        service.purgeOnce(REFERENCE);

        verify(mapper).deleteFeedbackBefore(eq(REFERENCE.minusMonths(1)), eq(1));
        verify(mapper).deleteAuditsBefore(eq(REFERENCE.minusMonths(24)), eq(1));
        verify(mapper).deletePlatformAuditsBefore(eq(REFERENCE.minusMonths(12)), eq(1));
    }

    @Test
    void scheduledRunSwallowsFailuresWithoutLeakingData() {
        when(mapper.deleteFeedbackBefore(any(), anyInt())).thenThrow(new IllegalStateException("database unavailable"));
        var service = new RetentionService(mapper, true, 24, 24, 12, 500);
        assertDoesNotThrow(service::purgeExpiredRecords);
    }
}
