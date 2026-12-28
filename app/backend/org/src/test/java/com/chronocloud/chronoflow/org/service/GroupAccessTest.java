package com.chronocloud.chronoflow.org.service;

import static org.junit.jupiter.api.Assertions.*;

import com.chronocloud.chronoflow.common.error.ApiException;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class GroupAccessTest {
    @Test void allAudienceIgnoresMemberIds() {
        assertEquals(List.of(), GroupAccess.selectedMemberIds("all", List.of(1L, 2L), 9L, List.of(1L, 2L)));
    }

    @Test void selectedAudienceDeduplicatesAndKeepsOrder() {
        assertEquals(List.of(3L, 1L),
                GroupAccess.selectedMemberIds("selected", List.of(3L, 1L, 3L), 9L, List.of(1L, 2L, 3L)));
    }

    @Test void selectedAudienceRejectsInvalidOrOutsiderMembers() {
        assertUnprocessable(() -> GroupAccess.selectedMemberIds("selected", List.of(), 9L, List.of(1L)));
        assertUnprocessable(() -> GroupAccess.selectedMemberIds("selected", Arrays.asList(1L, null), 9L, List.of(1L)));
        assertUnprocessable(() -> GroupAccess.selectedMemberIds("selected", List.of(0L), 9L, List.of(1L)));
        assertUnprocessable(() -> GroupAccess.selectedMemberIds("selected", List.of(1L, 2L), 9L, List.of(1L)));
    }

    @Test void groupTodoRequiresDueAt() {
        assertUnprocessable(() -> GroupAccess.validateDueAt(null));
        assertDoesNotThrow(() -> GroupAccess.validateDueAt(OffsetDateTime.parse("2026-12-31T18:00:00+08:00")));
    }

    @Test void timeRangeAllowsOneEndpointAndRejectsReversedRange() {
        OffsetDateTime start = OffsetDateTime.parse("2026-12-31T09:00:00+08:00");
        OffsetDateTime end = OffsetDateTime.parse("2026-12-31T10:00:00+08:00");
        assertDoesNotThrow(() -> GroupAccess.validateTimeRange(start, null));
        assertDoesNotThrow(() -> GroupAccess.validateTimeRange(null, end));
        assertDoesNotThrow(() -> GroupAccess.validateTimeRange(start, start));
        assertUnprocessable(() -> GroupAccess.validateTimeRange(null, null));
        assertUnprocessable(() -> GroupAccess.validateTimeRange(end, start));
    }

    private static void assertUnprocessable(Runnable action) {
        ApiException exception = assertThrows(ApiException.class, action::run);
        assertEquals(ApiException.Kind.UNPROCESSABLE, exception.kind());
    }
}
